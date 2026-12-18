'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { updateCompanyTask } = require('../modules/automation/taskOwnership');

test('automation task update binds both task ID and authenticated company ID', async () => {
  const calls = [];
  const db = {
    automation_tasks: {
      updateMany: async (args) => {
        calls.push(args);
        return { count: 1 };
      },
    },
  };

  await updateCompanyTask(db, 'company-a', 'task-a', { status: 'running' });
  assert.deepEqual(calls, [{
    where: { id: 'task-a', company_id: 'company-a' },
    data: { status: 'running' },
  }]);
});

test('automation task update rejects a foreign or reassigned task without writing', async () => {
  const calls = [];
  const db = {
    automation_tasks: {
      updateMany: async (args) => {
        calls.push(args);
        return { count: 0 };
      },
    },
  };

  await assert.rejects(
    () => updateCompanyTask(db, 'company-a', 'task-b', { status: 'cancelled' }),
    { message: 'TASK_NOT_FOUND' },
  );
  assert.equal(calls.length, 1);
  assert.deepEqual(calls[0].where, { id: 'task-b', company_id: 'company-a' });
});

test('automation task update fails closed without authenticated company context', async () => {
  await assert.rejects(
    () => updateCompanyTask({ automation_tasks: { updateMany: async () => ({ count: 1 }) } }, null, 'task-a', {}),
    { message: 'COMPANY_CONTEXT_REQUIRED' },
  );
});

test('all nested Automation Management task writes use the company-bound update helper', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const source = fs.readFileSync(
    path.join(__dirname, '../modules/automation/management/management.routes.js'),
    'utf8',
  );

  assert.equal((source.match(/await updateCompanyTask\(/g) || []).length, 4);
  assert.doesNotMatch(
    source,
    /automation_tasks\.update\(\s*\{\s*where:\s*\{\s*id:\s*req\.params\.taskId\s*\}/,
  );
});
