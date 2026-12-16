'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { draftService } = require('../modules/employees/employees.extended.service');

test('onboarding draft can be created without Aadhaar', async () => {
  let created;
  const db = {
    employee_onboarding_draft: {
      create: async ({ data }) => { created = data; return { id: 'draft-1' }; },
    },
  };
  const result = await draftService.createDraft(db, 'company-1', 'hr-user-1');
  assert.equal(result.draftId, 'draft-1');
  assert.equal(created.company_id, 'company-1');
  assert.equal(created.created_by, 'hr-user-1');
  assert.equal(created.aadhaar_hash, null);
});

test('draft step rejects an employee outside the authenticated company before writing', async () => {
  let updated = false;
  const db = {
    employee_onboarding_draft: {
      findFirst: async () => ({ completed_steps: '[]' }),
      updateMany: async () => { updated = true; },
    },
    employees: {
      findFirst: async ({ where }) => {
        assert.equal(where.id, 'foreign-employee');
        assert.equal(where.company_id, 'company-1');
        assert.equal(where.deleted_at, null);
        return null;
      },
    },
  };
  await assert.rejects(
    draftService.saveStep(db, 'company-1', 'draft-1', 1, { personal: {} }, 'foreign-employee'),
    { message: 'NOT_FOUND' },
  );
  assert.equal(updated, false);
});

test('draft cannot be marked complete before Employee Master is linked', async () => {
  const tx = {
    employee_onboarding_draft: {
      findFirst: async () => ({ id: 'draft-1', employee_id: null, is_complete: false }),
      updateMany: async () => { throw new Error('must not update an unlinked draft'); },
    },
    employees: { findFirst: async () => { throw new Error('must not query an absent employee link'); } },
  };
  const db = { $transaction: async (callback, options) => {
    assert.equal(options.isolationLevel, 'Serializable');
    return callback(tx);
  } };
  await assert.rejects(
    draftService.completeDraft(db, 'company-1', 'draft-1'),
    { message: 'EMPLOYEE_CONVERSION_REQUIRED' },
  );
});

test('draft completion rejects a linked employee from another company', async () => {
  const tx = {
    employee_onboarding_draft: {
      findFirst: async () => ({ id: 'draft-1', employee_id: 'foreign-employee', is_complete: false }),
      updateMany: async () => { throw new Error('must not complete a foreign employee draft'); },
    },
    employees: { findFirst: async ({ where }) => {
      assert.deepEqual(where, { id: 'foreign-employee', company_id: 'company-1', deleted_at: null });
      return null;
    } },
  };
  const db = { $transaction: async (callback) => callback(tx) };
  await assert.rejects(
    draftService.completeDraft(db, 'company-1', 'draft-1'),
    { message: 'LINKED_EMPLOYEE_NOT_FOUND' },
  );
});

test('draft completion links only a verified same-company Employee Master', async () => {
  let updateArgs;
  const tx = {
    employee_onboarding_draft: {
      findFirst: async () => ({ id: 'draft-1', employee_id: 'employee-1', is_complete: false }),
      updateMany: async (args) => { updateArgs = args; return { count: 1 }; },
    },
    employees: { findFirst: async ({ where }) => {
      assert.deepEqual(where, { id: 'employee-1', company_id: 'company-1', deleted_at: null });
      return { id: 'employee-1' };
    } },
  };
  const db = { $transaction: async (callback, options) => {
    assert.equal(options.isolationLevel, 'Serializable');
    return callback(tx);
  } };
  const result = await draftService.completeDraft(db, 'company-1', 'draft-1');
  assert.deepEqual(result, { completed: true, employeeId: 'employee-1', alreadyCompleted: false });
  assert.deepEqual(updateArgs.where, {
    id: 'draft-1',
    company_id: 'company-1',
    employee_id: 'employee-1',
    is_complete: false,
  });
  assert.equal(updateArgs.data.is_complete, true);
});
