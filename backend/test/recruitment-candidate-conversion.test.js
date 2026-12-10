'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const recruitmentService = require('../modules/recruitment/recruitment.service');

function makeDb(candidate) {
  const calls = [];
  const employee = { id: 'employee-1', employee_code: 'EMP0008' };
  const tx = {
    candidates: {
      findFirst: async (args) => {
        calls.push(['candidate.findFirst', args]);
        return candidate;
      },
      updateMany: async (args) => {
        calls.push(['candidate.updateMany', args]);
        if (candidate.stage === args.where.stage) {
          candidate.stage = args.data.stage;
          return { count: 1 };
        }
        return { count: 0 };
      },
    },
    employees: {
      findFirst: async () => ({ employee_code: 'EMP0007' }),
      create: async (args) => {
        calls.push(['employee.create', args]);
        return employee;
      },
    },
    candidate_stage_history: {
      create: async (args) => { calls.push(['history.create', args]); return args.data; },
    },
    job_requisitions: {
      updateMany: async (args) => { calls.push(['requisition.updateMany', args]); return { count: 1 }; },
    },
  };
  const db = {
    $transaction: async (callback, options) => {
      calls.push(['transaction.options', options]);
      return callback(tx);
    },
  };
  return { db, calls, employee };
}

test('candidate conversion atomically creates employee and joins candidate without unsupported fields', async () => {
  const candidate = {
    id: 'candidate-1', company_id: 'company-1', job_id: 'job-1',
    first_name: 'Asha', last_name: 'Sharma', email: 'asha@example.test',
    phone: '9999999999', stage: 'offer', deleted_at: null,
    job: {
      company_id: 'company-1', requisition_id: 'req-1',
      requisition: { department_id: 'dept-1', designation_id: 'desig-1', branch_id: 'branch-1', employment_type: 'full_time' },
    },
  };
  const { db, calls, employee } = makeDb(candidate);
  const result = await recruitmentService.convertToEmployee(db, 'company-1', 'candidate-1', {
    joiningDate: '2026-12-15', convertedBy: 'hr-1', workEmail: 'asha@company.test',
  });

  assert.equal(result.employee, employee);
  assert.equal(result.employeeCode, 'EMP0008');
  assert.equal(candidate.stage, 'joined');
  const create = calls.find(([name]) => name === 'employee.create')[1].data;
  assert.equal(create.personal_email, 'asha@example.test');
  assert.equal(create.work_email, 'asha@company.test');
  assert.equal(Object.hasOwn(create, 'candidate_id'), false);
  assert.equal(Object.hasOwn(create, 'candidateId'), false);
  assert.equal(calls.some(([name]) => name === 'history.create'), true);
  assert.equal(calls.some(([name]) => name === 'requisition.updateMany'), true);
  assert.equal(calls.find(([name]) => name === 'transaction.options')[1].isolationLevel, 'Serializable');
});

test('candidate already joined cannot be converted a second time', async () => {
  const candidate = {
    id: 'candidate-2', company_id: 'company-1', stage: 'joined',
    job: { company_id: 'company-1', requisition_id: 'req-1', requisition: {} },
  };
  const { db, calls } = makeDb(candidate);
  await assert.rejects(
    recruitmentService.convertToEmployee(db, 'company-1', 'candidate-2', {}),
    (error) => error.message === 'ALREADY_CONVERTED',
  );
  assert.equal(calls.some(([name]) => name === 'employee.create'), false);
});

test('candidate from another tenant is never selected for conversion', async () => {
  const candidate = null;
  const { db } = makeDb(candidate);
  await assert.rejects(
    recruitmentService.convertToEmployee(db, 'company-1', 'candidate-other-tenant', {}),
    (error) => error.message === 'NOT_FOUND',
  );
});
