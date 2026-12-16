'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { draftService } = require('../modules/employees/employees.extended.service');

test('duplicate check can be skipped when Aadhaar is not supplied', async () => {
  const db = {
    employees: { findFirst: async () => { throw new Error('must not query employees'); } },
    employee_onboarding_draft: { findFirst: async () => { throw new Error('must not query drafts'); } },
  };
  assert.deepEqual(
    await draftService.checkDuplicate(db, 'company-1', null),
    { isDuplicate: false, identityCheckSkipped: true },
  );
});

test('onboarding draft can be created without Aadhaar', async () => {
  let created;
  const db = {
    employee_onboarding_draft: {
      findFirst: async () => { throw new Error('Aadhaar-free drafts must not be deduplicated by identity'); },
      create: async ({ data }) => { created = data; return { id: 'draft-1' }; },
    },
  };
  const result = await draftService.createDraft(db, 'company-1', 'hr-user-1');
  assert.equal(result.draftId, 'draft-1');
  assert.equal(created.company_id, 'company-1');
  assert.equal(created.created_by, 'hr-user-1');
  assert.equal(created.aadhaar_hash, null);
});

test('draft step rejects an employee belonging to another company', async () => {
  let updated = false;
  const db = {
    employee_onboarding_draft: {
      findFirst: async () => ({ completed_steps: '[]' }),
      updateMany: async () => { updated = true; },
    },
    employees: {
      findFirst: async ({ where }) => {
        assert.deepEqual(where, {
          id: 'foreign-employee',
          company_id: 'company-1',
          deleted_at: null,
        });
        return null;
      },
    },
  };
  await assert.rejects(
    draftService.saveStep(db, 'company-1', 'draft-1', 1, { personal: {} }, 'foreign-employee'),
    { message: 'EMPLOYEE_NOT_FOUND_OR_NOT_IN_COMPANY' },
  );
  assert.equal(updated, false);
});

test('draft cannot be marked complete before Employee Master is linked', async () => {
  const db = {
    employee_onboarding_draft: {
      findFirst: async () => ({ id: 'draft-1', employee_id: null, is_complete: false }),
    },
  };
  await assert.rejects(
    draftService.completeDraft(db, 'company-1', 'draft-1'),
    { message: 'EMPLOYEE_CONVERSION_REQUIRED' },
  );
});
