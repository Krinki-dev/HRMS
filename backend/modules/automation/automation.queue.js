'use strict';

const MAX_CONCURRENT = parseInt(process.env.AADHAAR_MAX_CONCURRENT) || 2;
let activeWorkers = 0;
const taskQueue = [];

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
    // FOR SHARE conflicts with updates to company_id and remains held until
    // the child write commits. This closes the check-then-create reassignment race.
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
  // Check before capturing to avoid work for an already-foreign task. Recheck
  // under a row lock at insertion because ownership can change during capture.
  await requireCompanyTask(db, taskId, companyId);
  const buf = await page.screenshot({ type: 'png' });
  const dataUrl = `data:image/png;base64,${buf.toString('base64')}`;
  await withCompanyTaskLock(db, taskId, companyId, (tx) => tx.automation_screenshots.create({
    data: { task_id: taskId, screenshot_url: dataUrl, purpose },
  }));
  return dataUrl;
}

async function runWorker(taskId, payload) {
  const { db, companyId, ...workerPayload } = payload || {};
  if (!db || !companyId || typeof db.automation_tasks?.findFirst !== 'function') {
    throw new Error('A middleware-resolved Operational database handle and authenticated company context are required for an automation worker.');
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

async function processQueue() {
  if (activeWorkers >= MAX_CONCURRENT || taskQueue.length === 0) return;

  const { taskId, payload } = taskQueue.shift();
  activeWorkers++;
  console.log(`[AutoQueue] Starting job | taskId: ${taskId} | active: ${activeWorkers}/${MAX_CONCURRENT}`);

  runWorker(taskId, payload)
    .catch(async (err) => {
      console.error(`[AutoQueue] Job failed | taskId: ${taskId} |`, err.message);
      const { db, companyId } = payload || {};
      if (db && companyId) {
        try {
          await updateTask(db, taskId, {
            status: 'failed',
            completed_at: new Date(),
            error_message: err.message,
          }, companyId);
        } catch (updateError) {
          console.error('[AutoQueue] Failed to record task failure:', updateError.message);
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
  if (!payload?.companyId || !payload?.db || typeof payload.db.automation_tasks?.findFirst !== 'function') {
    throw new Error('A middleware-resolved Operational database handle and authenticated company context are required.');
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

module.exports = { enqueue, startWorker, runWorker, updateTask, addTaskLog, saveScreenshot, requireCompanyTask };
