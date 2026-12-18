'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const queue = require('../modules/automation/automation.queue');

function makeDb({ owned = true } = {}) {
  const events = [];
  const tx = {
    $queryRaw: async (strings, ...values) => {
      events.push({ type: 'lock', sql: Array.from(strings).join('?'), values });
      return owned ? [{ id: 'task-a' }] : [];
    },
    automation_logs: {
      create: async (args) => {
        events.push({ type: 'log', args });
        return { id: 'log-a' };
      },
    },
    automation_screenshots: {
      create: async (args) => {
        events.push({ type: 'screenshot', args });
        return { id: 'screenshot-a' };
      },
    },
  };
  const db = {
    events,
    automation_tasks: {
      findFirst: async () => ({ id: 'task-a' }),
    },
    $transaction: async (callback) => callback(tx),
  };
  return db;
}

test('automation log insertion locks the task using both task and company IDs', async () => {
  const db = makeDb();
  const result = await queue.addTaskLog(db, 'task-a', 'company-a', 1, 'started');

  assert.deepEqual(result, { id: 'log-a' });
  assert.deepEqual(db.events.map((event) => event.type), ['lock', 'log']);
  assert.match(db.events[0].sql, /WHERE id = \? AND company_id = \?\s+FOR SHARE/);
  assert.deepEqual(db.events[0].values, ['task-a', 'company-a']);
  assert.deepEqual(db.events[1].args.data, {
    task_id: 'task-a',
    step_number: 1,
    step_description: 'started',
    status: 'success',
    error: undefined,
  });
});

test('automation log insertion does not write when the locked task is foreign or reassigned', async () => {
  const db = makeDb({ owned: false });

  await assert.rejects(
    () => queue.addTaskLog(db, 'task-b', 'company-a', 1, 'foreign'),
    { message: 'TASK_NOT_FOUND' },
  );
  assert.deepEqual(db.events.map((event) => event.type), ['lock']);
});

test('automation screenshot insertion rechecks ownership after screenshot capture', async () => {
  const db = makeDb({ owned: false });
  let captured = false;

  await assert.rejects(
    () => queue.saveScreenshot(db, 'task-a', 'company-a', {
      screenshot: async () => {
        captured = true;
        return Buffer.from('image');
      },
    }),
    { message: 'TASK_NOT_FOUND' },
  );

  assert.equal(captured, true);
  assert.deepEqual(db.events.map((event) => event.type), ['lock']);
});

test('automation child writes fail closed without company context or transactions', async () => {
  const noContextDb = makeDb();
  await assert.rejects(
    () => queue.addTaskLog(noContextDb, 'task-a', null, 1, 'missing context'),
    { message: 'COMPANY_CONTEXT_REQUIRED' },
  );
  assert.equal(noContextDb.events.length, 0);

  await assert.rejects(
    () => queue.addTaskLog({ automation_tasks: {} }, 'task-a', 'company-a', 1, 'no transaction'),
    { message: 'TRANSACTION_REQUIRED' },
  );
});

test('screenshot ownership is checked again after a concurrent reassignment during capture', async () => {
  const db = makeDb({ owned: true });
  let finishCapture;
  const captureGate = new Promise((resolve) => { finishCapture = resolve; });
  let captureStarted;
  const started = new Promise((resolve) => { captureStarted = resolve; });

  const pending = queue.saveScreenshot(db, 'task-a', 'company-a', {
    screenshot: async () => {
      captureStarted();
      await captureGate;
      return Buffer.from('image');
    },
  });

  await started;
  // Simulate the task being reassigned after the preflight ownership read.
  db.$transaction = async (callback) => callback({
    $queryRaw: async (strings, ...values) => {
      db.events.push({ type: 'lock-after-reassignment', sql: Array.from(strings).join('?'), values });
      return [];
    },
    automation_screenshots: {
      create: async (args) => {
        db.events.push({ type: 'screenshot', args });
        return { id: 'screenshot-a' };
      },
    },
  });
  finishCapture();

  await assert.rejects(pending, { message: 'TASK_NOT_FOUND' });
  assert.deepEqual(db.events.map((event) => event.type), ['lock-after-reassignment']);
});
