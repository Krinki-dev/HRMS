'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const DATABASE_URL = process.env.OPERATIONAL_RESTRICTED_TEST_DATABASE_URL;

test('automation task helpers enforce company ownership with PostgreSQL', {
  skip: !DATABASE_URL && 'OPERATIONAL_RESTRICTED_TEST_DATABASE_URL is not configured',
}, async (t) => {
  const { PrismaClient } = require('@prisma/client');
  const db = new PrismaClient({ datasources: { db: { url: DATABASE_URL } } });
  const queue = require('../modules/automation/automation.queue');
  const { updateCompanyTask } = require('../modules/automation/taskOwnership');
  t.after(() => db.$disconnect());
  const a = await db.companies.create({ data: { name: 'Automation Isolation A' } });
  const b = await db.companies.create({ data: { name: 'Automation Isolation B' } });
  const taskA = await db.automation_tasks.create({ data: { company_id: a.id, task_type: 'aadhaar_kyc', status: 'running' } });
  const taskB = await db.automation_tasks.create({ data: { company_id: b.id, task_type: 'aadhaar_kyc', status: 'running' } });
  const reassignedTask = await db.automation_tasks.create({ data: { company_id: a.id, task_type: 'aadhaar_kyc', status: 'running' } });
  t.after(async () => {
    await db.automation_screenshots.deleteMany({ where: { task_id: { in: [taskA.id, taskB.id, reassignedTask.id] } } });
    await db.automation_logs.deleteMany({ where: { task_id: { in: [taskA.id, taskB.id, reassignedTask.id] } } });
    await db.automation_tasks.deleteMany({ where: { id: { in: [taskA.id, taskB.id, reassignedTask.id] } } });
    await db.companies.deleteMany({ where: { id: { in: [a.id, b.id] } } });
  });
  await assert.rejects(() => queue.updateTask(db, taskB.id, { status: 'cancelled' }, a.id), { message: 'TASK_NOT_FOUND' });
  await assert.rejects(() => queue.addTaskLog(db, taskB.id, a.id, 1, 'foreign log'), { message: 'TASK_NOT_FOUND' });
  await assert.rejects(() => queue.saveScreenshot(db, taskB.id, a.id, { screenshot: async () => Buffer.from('image') }), { message: 'TASK_NOT_FOUND' });
  await queue.addTaskLog(db, taskA.id, a.id, 1, 'company A log');
  await queue.saveScreenshot(db, taskA.id, a.id, { screenshot: async () => Buffer.from('image') });
  assert.equal(await db.automation_logs.count({ where: { task_id: taskB.id } }), 0);
  assert.equal(await db.automation_screenshots.count({ where: { task_id: taskB.id } }), 0);
  await assert.rejects(
    () => updateCompanyTask(db, a.id, taskB.id, { status: 'cancelled' }),
    { message: 'TASK_NOT_FOUND' },
  );
  await updateCompanyTask(db, a.id, taskA.id, { status: 'completed' });
  assert.equal((await db.automation_tasks.findUnique({ where: { id: taskA.id } })).status, 'completed');
  assert.equal((await db.automation_tasks.findUnique({ where: { id: taskB.id } })).status, 'running');

  // Reassign after screenshot preflight but before the child row is inserted.
  let releaseCapture;
  let captureStarted;
  const captureGate = new Promise((resolve) => { releaseCapture = resolve; });
  const started = new Promise((resolve) => { captureStarted = resolve; });
  const pendingScreenshot = queue.saveScreenshot(db, reassignedTask.id, a.id, {
    screenshot: async () => {
      captureStarted();
      await captureGate;
      return Buffer.from('image');
    },
  });
  await started;
  const reassigned = await db.automation_tasks.updateMany({
    where: { id: reassignedTask.id, company_id: a.id },
    data: { company_id: b.id },
  });
  assert.equal(reassigned.count, 1);
  releaseCapture();
  await assert.rejects(pendingScreenshot, { message: 'TASK_NOT_FOUND' });
  await assert.rejects(
    () => queue.addTaskLog(db, reassignedTask.id, a.id, 2, 'stale company log'),
    { message: 'TASK_NOT_FOUND' },
  );
  assert.equal(await db.automation_logs.count({ where: { task_id: reassignedTask.id } }), 0);
  assert.equal(await db.automation_screenshots.count({ where: { task_id: reassignedTask.id } }), 0);
});
