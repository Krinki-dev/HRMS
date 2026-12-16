'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  educationService,
  familyService,
  prevEmploymentService,
} = require('../modules/employees/employees.extended.service');

function makeDb(modelName, failOnCreate = 0) {
  const state = {
    rows: [{ id: 'existing-1', employee_id: 'employee-1', deleted_at: null }],
    createCount: 0,
    transactionCount: 0,
  };
  const delegate = {
    updateMany: async ({ where, data }) => {
      for (const row of state.rows) {
        if (row.employee_id === where.employee_id && row.deleted_at === null) {
          Object.assign(row, data);
        }
      }
      return { count: 1 };
    },
    create: async ({ data }) => {
      state.createCount += 1;
      if (failOnCreate && state.createCount === failOnCreate) {
        throw new Error('injected bulk replacement failure');
      }
      const row = { id: `created-${state.createCount}`, ...data, deleted_at: null };
      state.rows.push(row);
      return row;
    },
  };
  const employees = {
    findFirst: async ({ where }) => {
      assert.equal(where.id, 'employee-1');
      assert.equal(where.company_id, 'company-1');
      return { id: 'employee-1', company_id: 'company-1' };
    },
  };
  const tx = { [modelName]: delegate, employees };
  const db = {
    [modelName]: delegate,
    employees,
    $transaction: async (callback, options) => {
      state.transactionCount += 1;
      assert.equal(options.isolationLevel, 'Serializable');
      const before = structuredClone(state.rows);
      try {
        return await callback(tx);
      } catch (error) {
        state.rows = before;
        throw error;
      }
    },
  };
  return { db, state };
}

const scenarios = [
  {
    name: 'education',
    model: 'employee_education',
    service: educationService,
    rows: [{ eduLevel: 'graduate' }, { eduLevel: 'postgraduate' }],
    expected: 2,
  },
  {
    name: 'family',
    model: 'employee_family',
    service: familyService,
    rows: [{ name: 'Asha', relationship: 'spouse' }, { name: 'Ravi', relationship: 'child' }],
    expected: 2,
  },
  {
    name: 'previous employment',
    model: 'employee_prev_employment',
    service: prevEmploymentService,
    rows: [{ organizationName: 'Example Ltd' }, { organizationName: 'Sample Pvt Ltd' }],
    expected: 2,
  },
];

for (const scenario of scenarios) {
  test(`${scenario.name} bulk replacement validates ownership and replaces active rows in one transaction`, async () => {
    const { db, state } = makeDb(scenario.model);
    const result = await scenario.service.bulkReplace(db, 'company-1', 'employee-1', scenario.rows);
    assert.equal(state.transactionCount, 1);
    assert.equal(result.count, scenario.expected);
    assert.equal(state.rows.filter((row) => row.deleted_at === null).length, scenario.expected);
    assert.equal(state.rows.find((row) => row.id === 'existing-1').deleted_at instanceof Date, true);
  });

  test(`${scenario.name} bulk replacement propagates insert failure so transaction rolls back`, async () => {
    const { db, state } = makeDb(scenario.model, 2);
    await assert.rejects(
      scenario.service.bulkReplace(db, 'company-1', 'employee-1', scenario.rows),
      /injected bulk replacement failure/
    );
    assert.equal(state.transactionCount, 1);
    assert.deepEqual(state.rows, [
      { id: 'existing-1', employee_id: 'employee-1', deleted_at: null },
    ]);
  });
}

test('empty bulk replacement is a no-op and preserves existing records', async () => {
  for (const scenario of scenarios) {
    const { db, state } = makeDb(scenario.model);
    const result = await scenario.service.bulkReplace(db, 'company-1', 'employee-1', []);
    assert.deepEqual(result, { count: 0 });
    assert.equal(state.transactionCount, 0);
    assert.equal(state.rows[0].deleted_at, null);
  }
});
