'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const service = require('../modules/training/training.service');

const companyA = 'company-a';
const trainingA = 'training-a';
const employeeA = 'employee-a';
const employeeB = 'employee-b';

test('training deletion uses a company-bound conditional write', async () => {
  let updateCalled = false;
  const db = {
    trainings: {
      findFirst: async ({ where }) => {
        assert.deepEqual(where, { id: trainingA, company_id: companyA, deleted_at: null });
        return null;
      },
      updateMany: async ({ where }) => {
        assert.deepEqual(where, { id: trainingA, company_id: companyA, deleted_at: null });
        updateCalled = true;
        return { count: 0 };
      },
    },
  };
  await assert.rejects(service.remove(db, companyA, trainingA), /NOT_FOUND/);
  assert.equal(updateCalled, true);
});

test('training nominations reject employees outside the training company', async () => {
  let createCalled = false;
  const db = {
    $transaction: async (callback) => callback({
      trainings: { findFirst: async () => ({ id: trainingA, max_participants: 5 }) },
      users: { findFirst: async ({ where }) => ({ id: where.id, company_id: where.company_id }) },
      employees: { findMany: async ({ where }) => {
        assert.equal(where.company_id, companyA);
        return [];
      } },
      $queryRaw: async () => [],
      training_nominations: {
        findMany: async () => [],
        create: async () => { createCalled = true; },
      },
    }),
  };
  await assert.rejects(
    service.nominate(db, companyA, trainingA, { employeeIds: [employeeB], nominatedBy: 'manager-a' }),
    /NOT_FOUND/
  );
  assert.equal(createCalled, false);
});

test('attendance marking rejects a cross-company employee before writing', async () => {
  let writeCalled = false;
  const db = {
    $transaction: async (callback) => callback({
      trainings: { findFirst: async () => ({ id: trainingA }) },
      employees: { findMany: async () => [] },
      training_attendance: {
        findFirst: async () => null,
        create: async () => { writeCalled = true; },
        updateMany: async () => { writeCalled = true; return { count: 1 }; },
      },
    }),
  };
  await assert.rejects(
    service.markAttendance(db, companyA, trainingA, [{ employeeId: employeeB, attended: true }]),
    /NOT_FOUND/
  );
  assert.equal(writeCalled, false);
});

test('feedback cannot be submitted for a training or employee outside the company', async () => {
  let createCalled = false;
  const db = {
    $transaction: async (callback) => callback({
      trainings: { findFirst: async () => ({ id: trainingA }) },
      employees: { findFirst: async () => null },
      training_feedback: {
      findFirst: async () => null,
      create: async () => { createCalled = true; },
      },
    }),
  };
  await assert.rejects(
    service.submitFeedback(db, companyA, trainingA, employeeB, { overallRating: 5 }),
    /NOT_FOUND/
  );
  assert.equal(createCalled, false);
});

test('employee training history is restricted to the authenticated company', async () => {
  const db = {
    employees: { findFirst: async ({ where }) => {
      assert.deepEqual(where, { id: employeeB, company_id: companyA, deleted_at: null });
      return null;
    } },
    training_nominations: { findMany: async () => { throw new Error('must not query nominations'); } },
  };
  await assert.rejects(service.myTrainings(db, companyA, employeeB), /NOT_FOUND/);
});

test('training detail excludes feedback authored by employees from another company', async () => {
  const db = {
    trainings: {
      findFirst: async ({ where }) => {
        assert.deepEqual(where, { id: trainingA, company_id: companyA, deleted_at: null });
        return {
          id: trainingA,
          nominations: [],
          attendance: [],
          feedback: [
            { id: 'feedback-a', employee_id: employeeA, comments: 'Company A feedback' },
            { id: 'feedback-b', employee_id: employeeB, comments: 'Company B private feedback' },
          ],
        };
      },
    },
    employees: {
      findMany: async ({ where }) => {
        assert.equal(where.company_id, companyA);
        assert.deepEqual(new Set(where.id.in), new Set([employeeA, employeeB]));
        return [{ id: employeeA, first_name: 'A', last_name: 'Employee', employee_code: 'A001' }];
      },
    },
  };

  const result = await service.get(db, companyA, trainingA, null, true);
  assert.deepEqual(result.feedback.map((row) => row.id), ['feedback-a']);
  assert.equal(result.feedback[0].employee.id, employeeA);
});


test('training creation rejects a trainer employee from another company before writing', async () => {
  let createCalled = false;
  const db = {
    $transaction: async (callback) => callback({
      employees: { findFirst: async ({ where, select }) => {
        assert.deepEqual(where, {
          id: employeeB,
          company_id: companyA,
          deleted_at: null,
          status: { in: ['active', 'probation', 'notice'] },
        });
        assert.deepEqual(select, { id: true });
        return null;
      } },
      departments: { findFirst: async () => { throw new Error('department lookup must not run'); } },
      trainings: { create: async () => { createCalled = true; } },
    }),
  };

  await assert.rejects(
    service.create(db, companyA, {
      name: 'Cross-company trainer attempt',
      trainerEmpId: employeeB,
      targetDeptId: 'department-a',
      startDate: '2027-01-10',
    }),
    /NOT_FOUND/,
  );
  assert.equal(createCalled, false);
});

test('training creation rejects inactive or soft-deleted same-company trainers', async () => {
  let createCalled = false;
  const db = {
    $transaction: async (callback) => callback({
      employees: { findFirst: async () => null },
      departments: { findFirst: async () => { throw new Error('department lookup must not run'); } },
      trainings: { create: async () => { createCalled = true; } },
    }),
  };

  await assert.rejects(
    service.create(db, companyA, {
      name: 'Inactive trainer attempt',
      trainerEmpId: employeeA,
      startDate: '2027-01-10',
    }),
    /NOT_FOUND/,
  );
  assert.equal(createCalled, false);
});

test('training creation rejects a target department from another company before writing', async () => {
  let createCalled = false;
  const db = {
    $transaction: async (callback) => callback({
      employees: { findFirst: async () => ({ id: employeeA }) },
      departments: { findFirst: async ({ where, select }) => {
        assert.deepEqual(where, {
          id: 'department-b',
          company_id: companyA,
          is_active: true,
          deleted_at: null,
        });
        assert.deepEqual(select, { id: true });
        return null;
      } },
      trainings: { create: async () => { createCalled = true; } },
    }),
  };

  await assert.rejects(
    service.create(db, companyA, {
      name: 'Cross-company department attempt',
      trainerEmpId: employeeA,
      targetDeptId: 'department-b',
      startDate: '2027-01-10',
    }),
    /NOT_FOUND/,
  );
  assert.equal(createCalled, false);
});

test('training creation accepts active same-company trainer and department references', async () => {
  let createData;
  const db = {
    $transaction: async (callback) => callback({
      employees: { findFirst: async ({ where }) => {
        assert.equal(where.company_id, companyA);
        assert.equal(where.deleted_at, null);
        return { id: employeeA };
      } },
      departments: { findFirst: async ({ where }) => {
        assert.equal(where.company_id, companyA);
        assert.equal(where.is_active, true);
        assert.equal(where.deleted_at, null);
        return { id: 'department-a' };
      } },
      trainings: { create: async ({ data }) => {
        createData = data;
        return { id: 'training-new', ...data };
      } },
    }),
  };

  const result = await service.create(db, companyA, {
    name: 'Valid same-company training',
    trainerEmpId: employeeA,
    targetDeptId: 'department-a',
    startDate: '2027-01-10',
  });

  assert.equal(result.company_id, companyA);
  assert.equal(createData.trainer_employee_id, employeeA);
  assert.equal(createData.target_dept_id, 'department-a');
});

test('training update binds its final write to the authenticated company', async () => {
  let updateWhere;
  const db = {
    $transaction: async (callback) => callback({
      trainings: {
        findFirst: async () => ({ id: trainingA, company_id: companyA, name: 'Before', status: 'upcoming' }),
        updateMany: async ({ where }) => {
          updateWhere = where;
          return { count: 0 };
        },
      },
    }),
  };

  await assert.rejects(service.update(db, companyA, trainingA, { name: 'After' }), /NOT_FOUND/);
  assert.deepEqual(updateWhere, { id: trainingA, company_id: companyA, deleted_at: null });
});

test('attendance marking uses a transaction and refuses a foreign employee before writes', async () => {
  let attendanceWrite = false;
  const db = {
    $transaction: async (callback) => callback({
      trainings: { findFirst: async () => ({ id: trainingA }) },
      employees: { findMany: async () => [] },
      training_attendance: {
        findFirst: async () => null,
        create: async () => { attendanceWrite = true; },
        updateMany: async () => {
          attendanceWrite = true;
          return { count: 1 };
        },
      },
    }),
  };

  await assert.rejects(
    service.markAttendance(db, companyA, trainingA, [{ employeeId: employeeB, attended: true }]),
    /NOT_FOUND/,
  );
  assert.equal(attendanceWrite, false);
});



test('attendance cannot be marked with an empty list or duplicate employee rows', async () => {
  const db = { $transaction: async (callback) => callback({}) };
  await assert.rejects(service.markAttendance(db, companyA, trainingA, []), { message: 'ATTENDANCE_RECORDS_REQUIRED' });
  await assert.rejects(
    service.markAttendance(db, companyA, trainingA, [
      { employeeId: employeeA, attended: true },
      { employeeId: employeeA, attended: false },
    ]),
    { message: 'DUPLICATE_ATTENDANCE_RECORD' },
  );
});

test('feedback requires both a nomination and positive attendance', async () => {
  const base = {
    trainings: { findFirst: async () => ({ id: trainingA }) },
    employees: { findFirst: async () => ({ id: employeeA }) },
    training_nominations: { findFirst: async () => null },
    training_attendance: { findFirst: async () => null },
    training_feedback: { findFirst: async () => null, create: async () => { throw new Error('must not create feedback'); } },
  };
  const db = { $transaction: async (callback) => callback(base) };
  await assert.rejects(service.submitFeedback(db, companyA, trainingA, employeeA, {}), { message: 'NOT_NOMINATED' });

  base.training_nominations.findFirst = async () => ({ id: 'nomination-a' });
  await assert.rejects(service.submitFeedback(db, companyA, trainingA, employeeA, {}), { message: 'ATTENDANCE_REQUIRED' });
});
test('manager training nominations are limited to direct reports', async () => {
  const tx = {
    trainings: { findFirst: async () => ({ id: trainingA, max_participants: 5 }) },
    users: { findFirst: async () => ({ id: 'manager-user' }) },
    employees: {
      findMany: async ({ where }) => {
        if (where.id?.in) return [{ id: employeeB }];
        if (where.reporting_to) return [{ id: employeeA }];
        return [];
      },
      findFirst: async () => ({ id: 'manager-employee', department_id: 'dept-a' }),
    },
    $queryRaw: async () => [],
    training_nominations: { findMany: async () => [], create: async () => { throw new Error('must not create nomination'); } },
  };
  const db = { $transaction: async (callback) => callback(tx) };
  await assert.rejects(
    service.nominate(db, companyA, trainingA, {
      employeeIds: [employeeB], nominatedBy: 'manager-user',
      managerEmployeeId: 'manager-employee', isHR: false,
    }),
    /NOT_FOUND/,
  );
});

