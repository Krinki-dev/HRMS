'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { reviewFnFRecovery } = require('../modules/assets/assets.service')._test;

function setup({ requestedBy = 'hr-requester', existingSettlement = null } = {}) {
  const state = { updated: null, updateCount: 0 };
  const allocation = {
    id: 'allocation-1',
    asset_id: 'asset-1',
    employee_id: 'employee-1',
    deduction_requested_by: requestedBy,
  };
  const tx = {
    assets: { findFirst: async () => ({ id: 'asset-1' }) },
    asset_allocations: {
      findFirst: async () => ({ ...allocation, ...(state.updated || {}) }),
      updateMany: async ({ data }) => {
        state.updateCount += 1;
        state.updated = data;
        return { count: 1 };
      },
    },
    employees: { findFirst: async () => ({ id: 'employee-1' }) },
    users: { findFirst: async ({ where }) => ({ id: where.id, company_id: where.company_id }) },
    employee_exits: { findFirst: async () => existingSettlement ? ({ id: 'exit-1' }) : null },
    fnf_settlements: { findFirst: async ({ where }) => {
      if (existingSettlement) assert.deepEqual(where, { company_id: 'company-1', exit_id: 'exit-1', employee_id: 'employee-1' });
      return existingSettlement;
    } },
  };
  return {
    state,
    db: { $transaction: async (callback) => callback(tx) },
  };
}

test('Finance approval records reviewer and status separately from the requester', async () => {
  const { db, state } = setup();
  const result = await reviewFnFRecovery(db, 'company-1', 'asset-1', 'allocation-1', 'finance-1', 'approved');
  assert.equal(state.updateCount, 1);
  assert.equal(state.updated.deduction_status, 'approved');
  assert.equal(state.updated.deduction_reviewed_by, 'finance-1');
  assert.ok(state.updated.deduction_reviewed_at instanceof Date);
  assert.equal(result.id, 'allocation-1');
});

test('recovery requester cannot approve or reject their own request', async () => {
  const { db, state } = setup({ requestedBy: 'finance-1' });
  await assert.rejects(
    reviewFnFRecovery(db, 'company-1', 'asset-1', 'allocation-1', 'finance-1', 'approved'),
    /FNF_RECOVERY_SEPARATION_OF_DUTIES/
  );
  assert.equal(state.updateCount, 0);
});

test('Finance cannot change an asset recovery after an FnF draft exists', async () => {
  const { db, state } = setup({ existingSettlement: { id: 'settlement-1' } });
  await assert.rejects(
    reviewFnFRecovery(db, 'company-1', 'asset-1', 'allocation-1', 'finance-1', 'approved'),
    /FNF_DRAFT_ALREADY_CREATED/
  );
  assert.equal(state.updateCount, 0);
});

test('Finance rejection records a rejected status and review note without approving the deduction', async () => {
  const { db, state } = setup();
  await reviewFnFRecovery(db, 'company-1', 'asset-1', 'allocation-1', 'finance-1', 'rejected', 'No supporting damage report');
  assert.equal(state.updated.deduction_status, 'rejected');
  assert.equal(state.updated.deduction_reviewed_by, 'finance-1');
  assert.equal(state.updated.deduction_review_note, 'No supporting damage report');
});

test('Finance reviewer must be an active user of the same company', async () => {
  let updateCount = 0;
  const tx = {
    assets: { findFirst: async () => ({ id: 'asset-1' }) },
    asset_allocations: {
      findFirst: async () => ({ id: 'allocation-1', employee_id: 'employee-1', deduction_requested_by: 'hr-requester' }),
      updateMany: async () => { updateCount += 1; return { count: 1 }; },
    },
    employees: { findFirst: async () => ({ id: 'employee-1' }) },
    users: { findFirst: async ({ where }) => {
      assert.deepEqual(where, { id: 'finance-foreign', company_id: 'company-1', is_active: true, deleted_at: null });
      return null;
    } },
    employee_exits: { findFirst: async () => null },
    fnf_settlements: { findFirst: async () => null },
  };
  const db = { $transaction: async (callback) => callback(tx) };
  await assert.rejects(
    reviewFnFRecovery(db, 'company-1', 'asset-1', 'allocation-1', 'finance-foreign', 'approved'),
    /NOT_FOUND/
  );
  assert.equal(updateCount, 0);
});
