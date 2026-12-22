'use strict';

const { Queue, Worker } = require('bullmq');
const IORedis = require('ioredis');
const { PrismaClient } = require('@prisma/client');
const authService = require('../auth/auth.service');
const { encrypt, decrypt } = require('../../shared/utils/encryption');

const MAX_CONCURRENT = Math.max(1, Number.parseInt(process.env.AUTOMATION_MAX_CONCURRENT || '2', 10) || 2);
const QUEUE_NAME = 'hrms-automation-tasks';
let queue = null;
let workerInstance = null;
let redisConnection = null;

async function updateTask(db, taskId, updates, companyId) {
  if (!companyId) throw new Error('COMPANY_CONTEXT_REQUIRED');
  const result = await db.automation_tasks.updateMany({
    where: { id: taskId, company_id: companyId },
    data: updates,
  });
  if (result.count !== 1) throw new Error('TASK_NOT_FOUND');
  return result;
}

async function requireCompanyTask(db, taskId, companyId) {
  if (!companyId) throw new Error('COMPANY_CONTEXT_REQUIRED');
  const task = await db.automation_tasks.findFirst({
    where: { id: taskId, company_id: companyId },
    select: { id: true },
  });
  if (!task) throw new Error('TASK_NOT_FOUND');
  return task;
}

async function withCompanyTaskLock(db, taskId, companyId, operation) {
  if (!companyId) throw new Error('COMPANY_CONTEXT_REQUIRED');
  if (typeof db?.$transaction !== 'function') throw new Error('TRANSACTION_REQUIRED');

  return db.$transaction(async (tx) => {
    const ownedTasks = await tx.$queryRaw`
      SELECT id
      FROM "automation_tasks"
      WHERE id = ${taskId} AND company_id = ${companyId}
      FOR SHARE
    `;
    if (!Array.isArray(ownedTasks) || ownedTasks.length !== 1) {
      throw new Error('TASK_NOT_FOUND');
    }
    return operation(tx);
  });
}

async function addTaskLog(db, taskId, companyId, stepNumber, description, status = 'success', error = null) {
  return withCompanyTaskLock(db, taskId, companyId, (tx) => tx.automation_logs.create({
    data: {
      task_id: taskId,
      step_number: stepNumber,
      step_description: description,
      status,
      error: error || undefined,
    },
  }));
}

async function saveScreenshot(db, taskId, companyId, page, purpose = 'progress') {
  await requireCompanyTask(db, taskId, companyId);
  const buf = await page.screenshot({ type: 'png' });
  const dataUrl = `data:image/png;base64,${buf.toString('base64')}`;
  await withCompanyTaskLock(db, taskId, companyId, (tx) => tx.automation_screenshots.create({
    data: { task_id: taskId, screenshot_url: dataUrl, purpose },
  }));
  return dataUrl;
}

async function runWorker(taskId, payload) {
  const { db, companyId, centralTenantId, createdBy, ...workerPayload } = payload || {};
  if (!db || !companyId || !centralTenantId || !createdBy || typeof db.automation_tasks?.findFirst !== 'function') {
    throw new Error('A resolved Operational database, Central tenant, company and originating user are required for an automation worker.');
  }

  // Re-bind every queued identity to both sides of the tenant boundary. The
  // Central membership proves which tenant originated the job; the operational
  // user and task predicates prove company ownership inside that tenant DB.
  const [company, operationalUser, centralPrincipal, task] = await Promise.all([
    db.companies.findFirst({
      where: { id: companyId, is_active: true, deleted_at: null },
      select: { id: true },
    }),
    db.users.findFirst({
      where: { id: createdBy, company_id: companyId, is_active: true, deleted_at: null },
      select: { id: true, company_id: true },
    }),
    authService.getCentralPrincipal(createdBy, centralTenantId),
    db.automation_tasks.findFirst({
      where: {
        id: taskId,
        company_id: companyId,
        triggered_by: createdBy,
        status: { in: ['queued', 'running', 'captcha_required', 'otp_required'] },
      },
      select: { id: true },
    }),
  ]);
  if (!company || !operationalUser || !centralPrincipal || !task) {
    throw new Error('AUTOMATION_TENANT_COMPANY_USER_TASK_BINDING_INVALID');
  }

  const worker = require('./kyc/kyc.worker');
  const helpers = {
    updateTask: (tid, updates) => updateTask(db, tid, updates, companyId),
    addTaskLog: (tid, step, desc, status, error) => addTaskLog(db, tid, companyId, step, desc, status, error),
    saveScreenshot: (tid, page, purpose) => saveScreenshot(db, tid, companyId, page, purpose),
    db,
  };

  await worker.run(taskId, { ...workerPayload, companyId }, helpers);
}

async function processDurableJob(job) {
  const { taskId, tenantId, companyId, payload = {} } = job.data || {};
  if (!taskId || !tenantId || !companyId) throw new Error('AUTOMATION_JOB_CONTEXT_INVALID');

  const tenantContext = await authService.resolveTenantDbById(tenantId);
  if (!tenantContext?.url) throw new Error('AUTOMATION_TENANT_DATABASE_UNAVAILABLE');
  if (tenantContext.tenantId !== tenantId) {
    throw new Error('AUTOMATION_TENANT_CONTEXT_MISMATCH');
  }

  const aadhaarNumber = decrypt(payload.aadhaarNumberEncrypted);
  if (!aadhaarNumber) throw new Error('AUTOMATION_SENSITIVE_PAYLOAD_DECRYPTION_FAILED');

  const db = new PrismaClient({
    datasources: { db: { url: tenantContext.url } },
    log: process.env.NODE_ENV === 'development' ? ['warn', 'error'] : ['error'],
  });

  try {
    const { aadhaarNumberEncrypted: _encrypted, ...safePayload } = payload;
    await runWorker(taskId, {
      ...safePayload,
      aadhaarNumber,
      companyId,
      centralTenantId: tenantId,
      db,
    });
  } catch (error) {
    const finalAttempt = job.attemptsMade + 1 >= Number(job.opts.attempts || 1);
    if (finalAttempt) {
      await updateTask(db, taskId, {
        status: 'failed',
        completed_at: new Date(),
        error_message: error.message,
      }, companyId).catch((updateError) => {
        console.error('[AutoQueue] Failed to persist terminal task failure:', updateError.message);
      });
    }
    throw error;
  } finally {
    await db.$disconnect();
  }
}

function startWorker() {
  if (workerInstance) return workerInstance;
  const redisUrl = String(process.env.REDIS_URL || '').trim();
  if (!redisUrl) throw new Error('REDIS_URL is required for durable automation jobs; in-memory queue fallback is disabled.');

  redisConnection = new IORedis(redisUrl, {
    maxRetriesPerRequest: null,
    enableReadyCheck: true,
  });
  queue = new Queue(QUEUE_NAME, {
    connection: redisConnection,
    defaultJobOptions: {
      attempts: 3,
      backoff: { type: 'exponential', delay: 5000 },
      removeOnComplete: 1000,
      removeOnFail: 5000,
    },
  });
  workerInstance = new Worker(QUEUE_NAME, processDurableJob, {
    connection: redisConnection,
    concurrency: MAX_CONCURRENT,
  });
  workerInstance.on('error', (error) => {
    console.error('[AutoQueue] Durable worker error:', error.message);
  });
  queue.on('error', (error) => {
    console.error('[AutoQueue] Durable queue error:', error.message);
  });
  console.log(`[AutoQueue] Durable Redis queue active | concurrency: ${MAX_CONCURRENT}`);
  return workerInstance;
}

async function enqueue(taskType, taskId, payload) {
  if (taskType !== 'aadhaar_kyc') throw new Error(`Unknown taskType: ${taskType}`);
  if (!payload?.companyId || !payload?.centralTenantId || !payload?.createdBy || !payload?.db ||
      typeof payload.db.automation_tasks?.findFirst !== 'function') {
    throw new Error('A middleware-resolved Operational database handle, tenant ID, and authenticated company context are required.');
  }
  if (!queue) {
    await updateTask(payload.db, taskId, {
      status: 'failed',
      completed_at: new Date(),
      error_message: 'Durable automation queue is unavailable.',
    }, payload.companyId).catch(() => {});
    throw new Error('AUTOMATION_QUEUE_UNAVAILABLE: durable Redis worker is not initialized.');
  }

  const { db, companyId, centralTenantId, aadhaarNumber, ...safePayload } = payload;
  if (!/^\d{12}$/.test(String(aadhaarNumber || ''))) throw new Error('INVALID_AADHAAR_INPUT');
  const jobData = {
    taskId,
    tenantId: centralTenantId,
    companyId,
    payload: {
      ...safePayload,
      aadhaarNumberEncrypted: encrypt(String(aadhaarNumber)),
    },
  };

  try {
    await queue.add(taskType, jobData, {
      jobId: String(taskId),
      attempts: 3,
      backoff: { type: 'exponential', delay: 5000 },
      removeOnComplete: 1000,
      removeOnFail: 5000,
    });
  } catch (error) {
    await updateTask(db, taskId, {
      status: 'failed',
      completed_at: new Date(),
      error_message: 'Durable automation queue submission failed.',
    }, companyId).catch(() => {});
    throw error;
  }
  return { id: taskId };
}

async function stopWorker() {
  const worker = workerInstance;
  const activeQueue = queue;
  const connection = redisConnection;
  workerInstance = null;
  queue = null;
  redisConnection = null;
  await Promise.allSettled([
    worker?.close(),
    activeQueue?.close(),
  ]);
  if (connection) await connection.quit().catch(() => {});
}

module.exports = {
  enqueue,
  startWorker,
  stopWorker,
  runWorker,
  updateTask,
  addTaskLog,
  saveScreenshot,
  requireCompanyTask,
};
