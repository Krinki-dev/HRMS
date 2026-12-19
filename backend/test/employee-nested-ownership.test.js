'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const extended = require('../modules/employees/employees.extended.service');

const COMPANY_A = 'company-a';
const FOREIGN_EMPLOYEE = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const ACTIVE_EMPLOYEE = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';

function foreignParentDb() {
  const db = {
    employees: { findFirst: async () => null },
    $queryRaw: async () => [],
  };
  db.$transaction = (callback) => callback(db);
  return db;
}

test('all nested employee address, education, family, and previous-employment operations reject a foreign parent', async () => {
  const db = foreignParentDb();
  const operations = [
    () => extended.addressService.getAll(db, COMPANY_A, FOREIGN_EMPLOYEE),
    () => extended.addressService.upsert(db, COMPANY_A, FOREIGN_EMPLOYEE, 'local', {}),
    () => extended.addressService.copyLocalToPermanent(db, COMPANY_A, FOREIGN_EMPLOYEE),

    () => extended.educationService.list(db, COMPANY_A, FOREIGN_EMPLOYEE),
    () => extended.educationService.create(db, COMPANY_A, FOREIGN_EMPLOYEE, { eduLevel: 'degree' }),
    () => extended.educationService.update(db, COMPANY_A, FOREIGN_EMPLOYEE, 'education-a', {}),
    () => extended.educationService.remove(db, COMPANY_A, FOREIGN_EMPLOYEE, 'education-a'),
    () => extended.educationService.bulkReplace(db, COMPANY_A, FOREIGN_EMPLOYEE, []),

    () => extended.familyService.list(db, COMPANY_A, FOREIGN_EMPLOYEE),
    () => extended.familyService.create(db, COMPANY_A, FOREIGN_EMPLOYEE, { name: 'Member', relationship: 'child' }),
    () => extended.familyService.update(db, COMPANY_A, FOREIGN_EMPLOYEE, 'family-a', {}),
    () => extended.familyService.remove(db, COMPANY_A, FOREIGN_EMPLOYEE, 'family-a'),
    () => extended.familyService.validateNomineeTotal(db, COMPANY_A, FOREIGN_EMPLOYEE),
    () => extended.familyService.bulkReplace(db, COMPANY_A, FOREIGN_EMPLOYEE, []),

    () => extended.prevEmploymentService.list(db, COMPANY_A, FOREIGN_EMPLOYEE),
    () => extended.prevEmploymentService.create(db, COMPANY_A, FOREIGN_EMPLOYEE, {}),
    () => extended.prevEmploymentService.update(db, COMPANY_A, FOREIGN_EMPLOYEE, 'employment-a', {}),
    () => extended.prevEmploymentService.remove(db, COMPANY_A, FOREIGN_EMPLOYEE, 'employment-a'),
    () => extended.prevEmploymentService.bulkReplace(db, COMPANY_A, FOREIGN_EMPLOYEE, []),
  ];

  for (const operation of operations) {
    await assert.rejects(operation, /NOT_FOUND/);
  }
});

test('nested address reads and writes hold the authenticated employee ownership lock', async () => {
  let lock;
  let mutation;
  const db = {
    $transaction: async (callback) => callback(db),
    $queryRaw: async (strings, ...values) => {
      lock = { sql: strings.join('?'), values };
      return [{ id: ACTIVE_EMPLOYEE }];
    },
    employee_addresses: {
      findFirst: async () => ({ id: 'address-a' }),
      updateMany: async (args) => { mutation = args; return { count: 1 }; },
    },
  };

  await extended.addressService.upsert(db, COMPANY_A, ACTIVE_EMPLOYEE, 'local', {
    houseNo: '12',
    street: 'Main Road',
  });

  assert.match(lock.sql, /company_id = \?/);
  assert.match(lock.sql, /status = 'active'/);
  assert.match(lock.sql, /deleted_at IS NULL/);
  assert.match(lock.sql, /FOR SHARE/);
  assert.deepEqual(lock.values, [ACTIVE_EMPLOYEE, COMPANY_A]);
  assert.deepEqual(mutation.where, {
    id: 'address-a',
    employee_id: ACTIVE_EMPLOYEE,
    deleted_at: null,
  });
});

test('nested address reads fail before child lookup when the employee ownership lock misses', async () => {
  let childRead = false;
  const db = {
    $transaction: async (callback) => callback(db),
    $queryRaw: async () => [],
    employee_addresses: {
      findMany: async () => { childRead = true; return []; },
    },
  };

  await assert.rejects(
    () => extended.addressService.getAll(db, COMPANY_A, FOREIGN_EMPLOYEE),
    /NOT_FOUND/,
  );
  assert.equal(childRead, false);
});

test('nested education, family, and previous-employment reads hold the employee ownership lock', async () => {
  const events = [];
  const db = {
    $transaction: async callback => callback({
      $queryRaw: async (strings, ...values) => {
        events.push({ type: 'lock', sql: strings.join('?'), values });
        return [{ id: ACTIVE_EMPLOYEE }];
      },
      employee_education: { findMany: async () => { events.push({ type: 'education-read' }); return []; } },
      employee_family: { findMany: async () => { events.push({ type: 'family-read' }); return []; } },
      employee_prev_employment: { findMany: async () => { events.push({ type: 'previous-read' }); return []; } },
    }),
  };

  await extended.educationService.list(db, COMPANY_A, ACTIVE_EMPLOYEE);
  await extended.familyService.list(db, COMPANY_A, ACTIVE_EMPLOYEE);
  await extended.prevEmploymentService.list(db, COMPANY_A, ACTIVE_EMPLOYEE);

  assert.deepEqual(events.map(event => event.type), [
    'lock', 'education-read', 'lock', 'family-read', 'lock', 'previous-read',
  ]);
  for (const event of events.filter(event => event.type === 'lock')) {
    assert.match(event.sql, /company_id = \?/);
    assert.match(event.sql, /status = 'active'/);
    assert.match(event.sql, /deleted_at IS NULL/);
    assert.match(event.sql, /FOR SHARE/);
    assert.deepEqual(event.values, [ACTIVE_EMPLOYEE, COMPANY_A]);
  }
});

test('nested child updates and deletes fail closed when the child does not belong to the locked employee', async () => {
  const db = {
    $transaction: async callback => callback(db),
    $queryRaw: async () => [{ id: ACTIVE_EMPLOYEE }],
    employee_education: { updateMany: async args => {
      assert.deepEqual(args.where, { id: 'foreign-child', employee_id: ACTIVE_EMPLOYEE, deleted_at: null });
      return { count: 0 };
    } },
    employee_family: { updateMany: async args => {
      assert.deepEqual(args.where, { id: 'foreign-child', employee_id: ACTIVE_EMPLOYEE, deleted_at: null });
      return { count: 0 };
    } },
    employee_prev_employment: { updateMany: async args => {
      assert.deepEqual(args.where, { id: 'foreign-child', employee_id: ACTIVE_EMPLOYEE, deleted_at: null });
      return { count: 0 };
    } },
  };

  await assert.rejects(() => extended.educationService.update(db, COMPANY_A, ACTIVE_EMPLOYEE, 'foreign-child', {}), /NOT_FOUND/);
  await assert.rejects(() => extended.educationService.remove(db, COMPANY_A, ACTIVE_EMPLOYEE, 'foreign-child'), /NOT_FOUND/);
  await assert.rejects(() => extended.familyService.update(db, COMPANY_A, ACTIVE_EMPLOYEE, 'foreign-child', {}), /NOT_FOUND/);
  await assert.rejects(() => extended.familyService.remove(db, COMPANY_A, ACTIVE_EMPLOYEE, 'foreign-child'), /NOT_FOUND/);
  await assert.rejects(() => extended.prevEmploymentService.update(db, COMPANY_A, ACTIVE_EMPLOYEE, 'foreign-child', {}), /NOT_FOUND/);
  await assert.rejects(() => extended.prevEmploymentService.remove(db, COMPANY_A, ACTIVE_EMPLOYEE, 'foreign-child'), /NOT_FOUND/);
});

test('nested employee controllers pass the authenticated company to every child service', () => {
  const controller = fs.readFileSync(path.join(__dirname, '../modules/employees/employees.extended.controller.js'), 'utf8');
  for (const serviceName of ['addressService', 'educationService', 'familyService', 'prevEmploymentService']) {
    const calls = controller.split('\n').filter((line) => line.includes(serviceName + '.'));
    assert.ok(calls.length > 0, `expected mounted controller calls for ${serviceName}`);
    for (const line of calls) {
      assert.match(line, /req\.user\.companyId/, `${serviceName} call must pass authenticated companyId`);
    }
  }
});


test('empty bulk replacements atomically clear education, family, and prior employment records', async () => {
  const cleared = [];
  const db = {
    $queryRaw: async () => [{ id: 'employee-a' }],
    employee_education: { updateMany: async () => { cleared.push('education'); return { count: 2 }; } },
    employee_family: { updateMany: async () => { cleared.push('family'); return { count: 2 }; } },
    employee_prev_employment: { updateMany: async () => { cleared.push('previous'); return { count: 2 }; } },
  };
  db.$transaction = async (callback) => callback(db);

  assert.deepEqual(await extended.educationService.bulkReplace(db, COMPANY_A, 'employee-a', []), { count: 0 });
  assert.deepEqual(await extended.familyService.bulkReplace(db, COMPANY_A, 'employee-a', []), { count: 0 });
  assert.deepEqual(await extended.prevEmploymentService.bulkReplace(db, COMPANY_A, 'employee-a', []), { count: 0 });
  assert.deepEqual(cleared, ['education', 'family', 'previous']);
});


test('onboarding draft saveStep rejects a foreign or inactive employee link before updating the draft', async () => {
  let draftLookup = false;
  let draftUpdate = false;
  const tx = {
    $queryRaw: async (strings, ...values) => {
      assert.match(strings.join('?'), /FOR SHARE/);
      assert.deepEqual(values, [FOREIGN_EMPLOYEE, COMPANY_A]);
      return [];
    },
    employee_onboarding_draft: {
      findFirst: async () => { draftLookup = true; return { completed_steps: '[]' }; },
      updateMany: async () => { draftUpdate = true; return { count: 1 }; },
    },
  };
  const db = { $transaction: async (callback) => callback(tx) };

  await assert.rejects(
    () => extended.draftService.saveStep(db, COMPANY_A, 'draft-a', 3, { name: 'Test' }, FOREIGN_EMPLOYEE),
    /NOT_FOUND/
  );
  assert.equal(draftLookup, false);
  assert.equal(draftUpdate, false);
});

test('onboarding draft saveStep accepts only an active employee in the same company', async () => {
  let update;
  const tx = {
    $queryRaw: async (strings, ...values) => {
      const sql = strings.join('?');
      assert.match(sql, /company_id = \\?/);
      assert.match(sql, /status IN \\('active', 'probation', 'notice'\\)/);
      assert.match(sql, /FOR SHARE/);
      assert.deepEqual(values, [ACTIVE_EMPLOYEE, COMPANY_A]);
      return [{ id: ACTIVE_EMPLOYEE }];
    },
    employee_onboarding_draft: {
      findFirst: async () => ({ completed_steps: '[]' }),
      updateMany: async (args) => { update = args; return { count: 1 }; },
    },
  };
  const db = {
    $transaction: async (callback, options) => {
      assert.deepEqual(options, { isolationLevel: 'Serializable' });
      return callback(tx);
    },
  };

  await extended.draftService.saveStep(db, COMPANY_A, 'draft-a', 3, { name: 'Test' }, ACTIVE_EMPLOYEE);
  assert.equal(update.data.employee_id, ACTIVE_EMPLOYEE);
  assert.equal(update.where.company_id, COMPANY_A);
});


test('onboarding draft reads suppress foreign employee identifiers and completion fails closed', async () => {
  const foreignDraft = {
    id: 'draft-a',
    employee_id: FOREIGN_EMPLOYEE,
    current_step: 1,
    completed_steps: '[]',
    step1_data: '{}',
    step2_data: '{}',
    step3_data: '[]',
    step4_data: '[]',
    step5_data: '[]',
    step6_data: '[]',
    step7_data: '{}',
    step8_data: '{}',
  };
  const tx = {
    $queryRaw: async (strings, ...values) => {
      assert.match(strings.join('?'), /FOR SHARE/);
      assert.equal(values[1], COMPANY_A);
      return [];
    },
    employee_onboarding_draft: {
      findFirst: async () => foreignDraft,
      findMany: async () => [foreignDraft],
      updateMany: async () => { throw new Error('foreign-linked draft must not be completed'); },
    },
  };
  const db = { $transaction: async (callback) => callback(tx) };

  const detail = await extended.draftService.getDraft(db, COMPANY_A, 'draft-a');
  assert.equal(detail.employeeId, null);

  const listed = await extended.draftService.listDrafts(db, COMPANY_A);
  assert.equal(listed[0].employeeId, null);

  await assert.rejects(
    () => extended.draftService.completeDraft(db, COMPANY_A, 'draft-a'),
    /NOT_FOUND/,
  );
});


test('onboarding draft saveStep rejects malformed employee UUID before any database lookup', async () => {
  let employeeLookup = false;
  let draftLookup = false;
  let draftUpdate = false;
  const db = {
    employees: { findFirst: async () => { employeeLookup = true; return null; } },
    employee_onboarding_draft: {
      findFirst: async () => { draftLookup = true; return { completed_steps: '[]' }; },
      updateMany: async () => { draftUpdate = true; return { count: 1 }; },
    },
  };

  await assert.rejects(
    () => extended.draftService.saveStep(db, COMPANY_A, 'draft-a', 3, { name: 'Test' }, 'not-a-uuid'),
    { message: 'INVALID_EMPLOYEE_ID' }
  );
  assert.equal(employeeLookup, false);
  assert.equal(draftLookup, false);
  assert.equal(draftUpdate, false);
});
