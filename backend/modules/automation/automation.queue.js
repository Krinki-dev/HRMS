'use strict';

const MAX_CONCURRENT = parseInt(process.env.AADHAAR_MAX_CONCURRENT) || 2;
let activeWorkers = 0;
const taskQueue = [];

function makeTenantClient(dbUrl) {
  const { PrismaClient } = require('@prisma/client');
  return new PrismaClient({
    datasources: { db: { url: dbUrl } },
    log: ['error'],
  });
}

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

async function addTaskLog(db, taskId, companyId, stepNumber, description, status = 'success', error = null) {
  await requireCompanyTask(db, taskId, companyId);
  return db.automation_logs.create({
    data: {
      task_id: taskId,
      step_number: stepNumber,
      step_description: description,
      status,
      error: error || undefined,
    },
  });
}

async function saveScreenshot(db, taskId, companyId, page, purpose = 'progress') {
  await requireCompanyTask(db, taskId, companyId);
  const buf = await page.screenshot({ type: 'png' });
  const dataUrl = `data:image/png;base64,${buf.toString('base64')}`;
  await db.automation_screenshots.create({
    data: { task_id: taskId, screenshot_url: dataUrl, purpose },
  });
  return dataUrl;
}

async function runWorker(taskId, payload) {
  const { dbUrl, companyId, ...workerPayload } = payload || {};
  if (!dbUrl || !companyId) {
    throw new Error('A tenant database URL and authenticated company context are required for an automation worker.');
  }

  const db = makeTenantClient(dbUrl);
  const worker = require('./kyc/kyc.worker');
  const helpers = {
    updateTask: (tid, updates) => updateTask(db, tid, updates, companyId),
    addTaskLog: (tid, step, desc, status, error) => addTaskLog(db, tid, companyId, step, desc, status, error),
    saveScreenshot: (tid, page, purpose) => saveScreenshot(db, tid, companyId, page, purpose),
    db,
  };

  try {
    await worker.run(taskId, { ...workerPayload, companyId }, helpers);
  } finally {
    await db.$disconnect().catch(() => {});
  }
}

async function processQueue() {
  if (activeWorkers >= MAX_CONCURRENT || taskQueue.length === 0) return;

  const { taskId, payload } = taskQueue.shift();
  activeWorkers++;
  console.log(`[AutoQueue] Starting job | taskId: ${taskId} | active: ${activeWorkers}/${MAX_CONCURRENT}`);

  runWorker(taskId, payload)
    .catch(async (err) => {
      console.error(`[AutoQueue] Job failed | taskId: ${taskId} |`, err.message);
      const { dbUrl, companyId } = payload || {};
      if (dbUrl && companyId) {
        const db = makeTenantClient(dbUrl);
        try {
          await updateTask(db, taskId, {
            status: 'failed',
            completed_at: new Date(),
            error_message: err.message,
          }, companyId);
        } catch (updateError) {
          console.error('[AutoQueue] Failed to record task failure:', updateError.message);
        } finally {
          await db.$disconnect().catch(() => {});
        }
      }
    })
    .finally(() => {
      activeWorkers--;
      console.log(`[AutoQueue] Job finished | taskId: ${taskId} | active: ${activeWorkers}/${MAX_CONCURRENT}`);
      processQueue();
    });

  processQueue();
}

function enqueue(taskType, taskId, payload) {
  if (taskType !== 'aadhaar_kyc') throw new Error(`Unknown taskType: ${taskType}`);
  if (!payload?.companyId || !payload?.dbUrl) {
    throw new Error('A tenant database URL and authenticated company context are required.');
  }
  taskQueue.push({ taskId, payload });
  console.log(`[AutoQueue] Enqueued | taskId: ${taskId} | queue length: ${taskQueue.length}`);
  processQueue();
  return Promise.resolve({ id: taskId });
}

function startWorker() {
  console.log(`[AutoQueue] In-process queue | concurrency: ${MAX_CONCURRENT}`);
  return null;
}

module.exports = { enqueue, startWorker, updateTask, addTaskLog, saveScreenshot, requireCompanyTask };
