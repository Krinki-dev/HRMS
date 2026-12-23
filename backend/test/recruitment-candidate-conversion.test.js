'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const recruitmentService = require('../modules/recruitment/recruitment.service');

function candidate(overrides = {}) {
  return {
    id: 'candidate-1',
    company_id: 'company-1',
    first_name: 'Asha',
    last_name: 'Sharma',
    email: 'asha@example.test',
    phone: '9999999999',
    stage: 'offer',
    converted_employee_id: null,
    job: {
      company_id: 'company-1',
      requisition_id: 'requisition-1',
      requisition: {
        id: 'requisition-1',
        company_id: 'company-1',
        deleted_at: null,
        department_id: 'department-1',
        designation_id: 'designation-1',
        branch_id: 'branch-1',
        employment_type: 'permanent',
      },
    },
    ...overrides,
  };
}

function conversionDb(candidateRow, lastNumber = 4) {
  const calls = { employeeCreate: 0, draftCreate: 0, candidateUpdate: 0, historyCreate: 0, requisitionUpdate: 0, candidateDocumentLink: 0, rawQueries: [] };
  const tx = {
    users: { findFirst: async ({ where }) => ({ id: where.id, company_id: where.company_id }) },
    $queryRaw: async (strings, ...values) => {
      const query = Array.isArray(strings) ? strings.join('?') : String(strings);
      calls.rawQueries.push({ query, values });
      return query.includes('pg_advisory_xact_lock') ? [] : [{ last_number: lastNumber }];
    },
    candidates: {
      findFirst: async () => candidateRow,
      updateMany: async ({ where, data }) => { calls.candidateUpdate++; calls.candidateUpdateWhere = where; return { count: 1 }; },
    },
    offers: { findFirst: async () => null },
    candidate_documents: { updateMany: async ({ where, data }) => { calls.candidateDocumentLink++; calls.documentLinkWhere = where; calls.documentLinkData = data; return { count: 2 }; } },
    employees: {
      findFirst: async () => ({ employee_code: 'EMP0004' }),
      create: async ({ data }) => { calls.employeeCreate++; return { id: 'employee-1', ...data }; },
    },
    employee_onboarding_draft: {
      create: async ({ data }) => { calls.draftCreate++; return { id: 'draft-1', ...data }; },
    },
    candidate_stage_history: {
      create: async () => { calls.historyCreate++; return { id: 'history-1' }; },
    },
    job_requisitions: {
      updateMany: async () => { calls.requisitionUpdate++; return { count: 1 }; },
    },
    departments: { findFirst: async () => ({ id: 'department-1' }) },
    designations: { findFirst: async () => ({ id: 'designation-1' }) },
    branches: { findFirst: async () => ({ id: 'branch-1' }) },
    audit_logs: { create: async () => ({ id: 'audit-1' }) },
  };
  const db = {
    $transaction: async (callback, options) => {
      calls.transactionOptions = options;
      return callback(tx);
    },
  };
  return { db, calls };
}

test('candidate conversion atomically creates Employee Master and onboarding draft', async () => {
  const { db, calls } = conversionDb(candidate());
  const result = await recruitmentService.convertToEmployee(db, 'company-1', 'candidate-1', {
    joiningDate: '2027-01-05T00:00:00.000Z',
    convertedBy: 'hr-user-1',
  });

  assert.equal(result.employee.id, 'employee-1');
  assert.equal(result.employeeCode, 'EMP0005');
  assert.equal(result.onboardingDraftCreated, true);
  assert.equal(calls.employeeCreate, 1);
  assert.equal(calls.draftCreate, 1);
  assert.equal(calls.candidateUpdate, 1);
  assert.equal(calls.historyCreate, 1);
  assert.equal(calls.requisitionUpdate, 1);
  assert.equal(calls.candidateDocumentLink, 1);
  assert.equal(calls.documentLinkWhere.candidate_id, 'candidate-1');
  assert.equal(calls.documentLinkData.employee_id, 'employee-1');
  assert.equal(calls.transactionOptions.isolationLevel, 'Serializable');
  assert.match(calls.rawQueries[0].query, /pg_advisory_xact_lock\(0, hashtext\(\?\)\)/);
  assert.deepEqual(calls.rawQueries[0].values, ['company-1']);
});

test('candidate conversion allocates employee codes using numeric suffixes beyond four digits', async () => {
  const { db } = conversionDb(candidate(), 10000);
  const result = await recruitmentService.convertToEmployee(db, 'company-1', 'candidate-1', {});
  assert.equal(result.employeeCode, 'EMP10001');
});

test('candidate conversion rejects a job requisition owned by another company', async () => {
  const row = candidate({
    job: {
      company_id: 'company-1',
      requisition_id: 'foreign-requisition',
      requisition: {
        id: 'foreign-requisition',
        company_id: 'company-2',
        deleted_at: null,
        department_id: null,
        designation_id: null,
        branch_id: null,
        employment_type: 'permanent',
      },
    },
  });
  const { db, calls } = conversionDb(row);
  await assert.rejects(
    recruitmentService.convertToEmployee(db, 'company-1', 'candidate-1', {}),
    { message: 'JOB_NOT_FOUND_OR_NOT_IN_COMPANY' },
  );
  assert.equal(calls.employeeCreate, 0);
  assert.equal(calls.draftCreate, 0);
});

test('candidate conversion retry returns the existing linked employee', async () => {
  const row = candidate({ converted_employee_id: 'employee-existing', stage: 'joined' });
  const calls = { employeeCreate: 0, draftCreate: 0 };
  const tx = {
    candidates: { findFirst: async () => row },
    employees: { findFirst: async () => ({ id: 'employee-existing', employee_code: 'EMP0008' }), create: async () => { calls.employeeCreate++; } },
    candidate_documents: { updateMany: async ({ where, data }) => { calls.documentLinkWhere = where; calls.documentLinkData = data; return { count: 1 }; } },
    employee_onboarding_draft: { create: async () => { calls.draftCreate++; } },
  };
  const db = { $transaction: async (callback) => callback(tx) };
  const result = await recruitmentService.convertToEmployee(db, 'company-1', 'candidate-1', {});
  assert.equal(result.alreadyConverted, true);
  assert.equal(result.employeeCode, 'EMP0008');
  assert.equal(calls.employeeCreate, 0);
  assert.equal(calls.draftCreate, 0);
  assert.equal(calls.documentLinkData.employee_id, 'employee-existing');
});


test('candidate creation rejects a job posting outside the authenticated company', async () => {
  let candidateCreated = false;
  const tx = {
    job_postings: { findFirst: async () => null },
    candidates: { create: async () => { candidateCreated = true; } },
  };
  const db = { $transaction: async (callback) => callback(tx) };
  await assert.rejects(
    recruitmentService.addCandidate(db, 'company-1', { firstName: 'Asha', jobId: 'foreign-job' }),
    { message: 'JOB_NOT_FOUND_OR_NOT_IN_COMPANY' },
  );
  assert.equal(candidateCreated, false);
});


test('candidate conversion waits for an existing offer to be accepted', async () => {
  const row = candidate();
  let employeeCreated = false;
  const tx = {
    candidates: { findFirst: async () => row },
    offers: { findFirst: async () => ({ status: 'generated' }) },
    employees: { findFirst: async () => ({ employee_code: 'EMP0004' }), create: async () => { employeeCreated = true; } },
  };
  const db = { $transaction: async callback => callback(tx) };
  await assert.rejects(
    recruitmentService.convertToEmployee(db, 'company-1', 'candidate-1', {}),
    { message: 'OFFER_NOT_ACCEPTED' },
  );
  assert.equal(employeeCreated, false);
});


test('candidate conversion rejects foreign or inactive requisition organization references', async () => {
  const { db } = conversionDb(candidate());
  const tx = {
    candidates: { findFirst: async () => candidate() },
    offers: { findFirst: async () => null },
    departments: { findFirst: async () => null },
    employees: { findFirst: async () => ({ employee_code: 'EMP0004' }), create: async () => { throw new Error('must not create employee'); } },
  };
  db.$transaction = async callback => callback(tx);
  await assert.rejects(
    recruitmentService.convertToEmployee(db, 'company-1', 'candidate-1', {}),
    { message: 'REQUISITION_ORG_ASSIGNMENT_INVALID' },
  );
});


test('requisition creation rejects a foreign-company department before insert', async () => {
  let createCalled = false;
  const tx = {
    users: { findFirst: async ({ where }) => ({ id: where.id, company_id: where.company_id }) },
    departments: { findFirst: async ({ where }) => {
      assert.deepEqual(where, { id: 'department-b', company_id: 'company-1', is_active: true, deleted_at: null });
      return null;
    } },
    job_requisitions: { create: async () => { createCalled = true; } },
  };
  const db = { $transaction: async (callback) => callback(tx) };

  await assert.rejects(
    recruitmentService.createRequisition(db, 'company-1', 'user-a', {
      jobTitle: 'Engineer',
      departmentId: 'department-b',
    }),
    { message: 'REQUISITION_ORG_ASSIGNMENT_INVALID' },
  );
  assert.equal(createCalled, false);
});

test('requisition update rejects a foreign-company branch before mutation', async () => {
  let updateCalled = false;
  const tx = {
    job_requisitions: {
      findFirst: async ({ where }) => {
        assert.deepEqual(where, { id: 'requisition-a', company_id: 'company-1', deleted_at: null });
        return {
          id: 'requisition-a',
          status: 'approved',
          department_id: null,
          designation_id: null,
          branch_id: null,
          job_title: 'Engineer',
        };
      },
      update: async () => { updateCalled = true; },
    },
    branches: { findFirst: async ({ where }) => {
      assert.deepEqual(where, { id: 'branch-b', company_id: 'company-1', is_active: true, deleted_at: null });
      return null;
    } },
  };
  const db = { $transaction: async (callback) => callback(tx) };

  await assert.rejects(
    recruitmentService.updateRequisition(db, 'company-1', 'requisition-a', { branchId: 'branch-b' }),
    { message: 'REQUISITION_ORG_ASSIGNMENT_INVALID' },
  );
  assert.equal(updateCalled, false);
});

test('requisition creation accepts active same-company department, designation and branch references', async () => {
  let createData;
  const tx = {
    users: { findFirst: async ({ where }) => ({ id: where.id, company_id: where.company_id }) },
    departments: { findFirst: async ({ where }) => where.company_id === 'company-1' && where.is_active && where.deleted_at === null ? { id: where.id } : null },
    designations: { findFirst: async ({ where }) => where.company_id === 'company-1' && where.is_active && where.deleted_at === null ? { id: where.id } : null },
    branches: { findFirst: async ({ where }) => where.company_id === 'company-1' && where.is_active && where.deleted_at === null ? { id: where.id } : null },
    job_requisitions: { create: async ({ data }) => { createData = data; return { id: 'requisition-new', ...data }; } },
  };
  const db = { $transaction: async (callback) => callback(tx) };

  const result = await recruitmentService.createRequisition(db, 'company-1', 'user-a', {
    jobTitle: 'Engineer',
    departmentId: 'department-a',
    designationId: 'designation-a',
    branchId: 'branch-a',
  });

  assert.equal(result.company_id, 'company-1');
  assert.equal(createData.department_id, 'department-a');
  assert.equal(createData.designation_id, 'designation-a');
  assert.equal(createData.branch_id, 'branch-a');
});
