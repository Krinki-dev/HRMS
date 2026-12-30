'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const service = require('../modules/performance/performance.service');

const companyA = 'company-a';
const cycleB = 'cycle-b';
const employeeB = 'employee-b';

test('cycle activation refuses a cycle owned by another company before changing any cycle', async () => {
  let updateManyCalled = false;
  const tx = { appraisal_cycles: { findFirst: async () => null, updateMany: async () => { updateManyCalled = true; } } };
  const db = { $transaction: async (callback) => callback(tx) };
  await assert.rejects(service.activateCycle(db, companyA, cycleB), /CYCLE_NOT_FOUND/);
  assert.equal(updateManyCalled, false);
});

test('goal creation rejects a cycle outside the employee company', async () => {
  let createCalled = false;
  const tx = {
    employees: { findFirst: async () => ({ id: 'employee-a' }) },
    appraisal_cycles: { findFirst: async () => null },
    performance_goals: { create: async () => { createCalled = true; } },
  };
  const db = { $transaction: async (callback) => callback(tx) };
  await assert.rejects(
    service.createGoal(db, companyA, 'employee-a', { cycleId: cycleB, title: 'Goal', weightage: 20 }),
    /CYCLE_NOT_FOUND/
  );
  assert.equal(createCalled, false);
});

test('my-goal listing rejects an employee from another company', async () => {
  let queryCalled = false;
  const db = {
    employees: { findFirst: async () => null },
    performance_goals: { findMany: async () => { queryCalled = true; return []; } },
  };
  await assert.rejects(service.listMyGoals(db, companyA, employeeB), /NOT_FOUND/);
  assert.equal(queryCalled, false);
});

test('manager appraisal rejects a cross-company employee before writing', async () => {
  let createCalled = false;
  const tx = {
    users: { findFirst: async () => ({ id: 'manager-a' }) },
    employees: { findFirst: async () => null },
    appraisal_cycles: { findFirst: async () => ({ id: 'cycle-a' }) },
    appraisals: { findFirst: async () => null, create: async () => { createCalled = true; } },
  };
  const db = { $transaction: async (callback) => callback(tx) };
  await assert.rejects(
    service.submitManagerAppraisal(db, companyA, 'manager-a', 'manager-employee-a', false, { employeeId: employeeB }),
    /NOT_FOUND/
  );
  assert.equal(createCalled, false);
});

test('appraisal finalization rejects an appraisal from another company', async () => {
  let updateCalled = false;
  const tx = { appraisals: { findFirst: async () => null, updateMany: async () => { updateCalled = true; return { count: 1 }; } } };
  const db = { $transaction: async (callback) => callback(tx) };
  await assert.rejects(service.finalizeAppraisal(db, companyA, 'appraisal-b', 'manager-a', 'manager-employee-a', false, {}), /NOT_FOUND/);
  assert.equal(updateCalled, false);
});

test('team appraisal query requires the selected cycle to belong to the company', async () => {
  let appraisalsQueried = false;
  const db = {
    appraisal_cycles: { findFirst: async () => null },
    appraisals: { findMany: async () => { appraisalsQueried = true; return []; } },
  };
  await assert.rejects(service.getTeamAppraisals(db, companyA, cycleB), /CYCLE_NOT_FOUND/);
  assert.equal(appraisalsQueried, false);
});


test('foreign-company cycle close performs no write', async () => {
  let updateCalled = false;
  const db = {
    appraisal_cycles: {
      findFirst: async ({ where }) => {
        assert.deepEqual(where, { id: cycleB, company_id: companyA });
        return null;
      },
      updateMany: async () => { updateCalled = true; return { count: 1 }; },
    },
  };
  await assert.rejects(service.closeCycle(db, companyA, cycleB), /CYCLE_NOT_FOUND/);
  assert.equal(updateCalled, false);
});

test('foreign-company goal approval performs no write', async () => {
  let updateCalled = false;
  const tx = {
    users: { findFirst: async ({ where }) => { assert.deepEqual(where, { id: 'manager-a', company_id: companyA, is_active: true, deleted_at: null }); return { id: 'manager-a' }; } },
    performance_goals: { findFirst: async ({ where }) => { assert.deepEqual(where, { id: 'goal-b', cycle: { company_id: companyA } }); return null; }, updateMany: async () => { updateCalled = true; return { count: 1 }; } },
  };
  const db = { $transaction: async (callback) => callback(tx) };
  await assert.rejects(service.approveGoal(db, companyA, 'manager-a', 'manager-employee-a', false, 'goal-b'), /NOT_FOUND/);
  assert.equal(updateCalled, false);
});

test('goal approval refuses an employee from another company before write', async () => {
  let updateCalled = false;
  const tx = {
    users: { findFirst: async () => ({ id: 'manager-a' }) },
    performance_goals: { findFirst: async () => ({ id: 'goal-a', employee_id: employeeB }), updateMany: async () => { updateCalled = true; return { count: 1 }; } },
    employees: { findFirst: async () => null },
  };
  const db = { $transaction: async (callback) => callback(tx) };
  await assert.rejects(service.approveGoal(db, companyA, 'manager-a', 'manager-employee-a', false, 'goal-a'), /NOT_FOUND/);
  assert.equal(updateCalled, false);
});


test('Performance approval and finalization routes require dedicated approve permission', () => {
  const routes = fs.readFileSync(path.join(__dirname, '../modules/performance/performance.routes.js'), 'utf8');
  assert.match(routes, /router\.put\s*\('\/goals\/:id\/approve',\s*can\('approve'\)/);
  assert.match(routes, /router\.put\s*\('\/appraisals\/:id\/finalize',\s*can\('approve'\)/);
});


test('Performance finalization controller maps incomplete, duplicate and invalid rating errors', () => {
  const controller = fs.readFileSync(path.join(__dirname, '../modules/performance/performance.controller.js'), 'utf8');
  assert.match(controller, /APPRAISALS_INCOMPLETE/);
  assert.match(controller, /ALREADY_FINALIZED/);
  assert.match(controller, /INVALID_OVERALL_RATING/);
});


test('Performance manager-scope controller uses authenticated employee identity and trusted HR bypass', () => {
  const controller = fs.readFileSync(path.join(__dirname, '../modules/performance/performance.controller.js'), 'utf8');
  assert.match(controller, /req\.user\.employeeId/);
  assert.match(controller, /isTrustedHR\(req\)/);
});
