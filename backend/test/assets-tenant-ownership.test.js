'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const service = require('../modules/assets/assets.service');

const companyA = 'company-a';
const assetA = 'asset-a';
const employeeB = 'employee-b';

test('asset allocation rejects an employee from another company', async () => {
  let createCalled = false;
  const db = {
    assets: {
      findFirst: async () => ({ id: assetA, company_id: companyA, status: 'available', condition: 'good' }),
      update: async () => {},
    },
    employees: { findFirst: async ({ where }) => {
      assert.equal(where.company_id, companyA);
      return null;
    } },
    asset_allocations: { create: async () => { createCalled = true; } },
  };
  await assert.rejects(
    service.allocate(db, companyA, assetA, { employeeId: employeeB }),
    /NOT_FOUND/
  );
  assert.equal(createCalled, false);
});

test('asset deletion refuses an asset owned by another company', async () => {
  let allocationQueried = false;
  let updateCalled = false;
  const db = {
    assets: {
      findFirst: async ({ where }) => {
        assert.equal(where.company_id, companyA);
        return null;
      },
      update: async () => { updateCalled = true; },
    },
    asset_allocations: { findFirst: async () => { allocationQueried = true; return null; } },
  };
  await assert.rejects(service.remove(db, companyA, assetA), /NOT_FOUND/);
  assert.equal(allocationQueried, false);
  assert.equal(updateCalled, false);
});

test('asset return refuses an asset owned by another company', async () => {
  let allocationQueried = false;
  const db = {
    assets: { findFirst: async () => null },
    asset_allocations: { findFirst: async () => { allocationQueried = true; return null; } },
  };
  await assert.rejects(service.returnAsset(db, companyA, assetA, {}), /NOT_FOUND/);
  assert.equal(allocationQueried, false);
});

test('employee asset history verifies employee company and filters parent assets', async () => {
  let allocationsQueried = false;
  const db = {
    employees: { findFirst: async ({ where }) => {
      assert.equal(where.company_id, companyA);
      return null;
    } },
    asset_allocations: { findMany: async () => { allocationsQueried = true; return []; } },
  };
  await assert.rejects(service.byEmployee(db, companyA, employeeB), /NOT_FOUND/);
  assert.equal(allocationsQueried, false);
});

test('asset detail hides allocation records linked to employees from another company', async () => {
  const db = {
    assets: {
      findFirst: async ({ where }) => {
        assert.deepEqual(where, { id: assetA, company_id: companyA, deleted_at: null });
        return {
          id: assetA,
          allocations: [
            { id: 'allocation-a', employee_id: 'employee-a', deduction_amount: 100 },
            { id: 'allocation-b', employee_id: employeeB, deduction_amount: 9000 },
          ],
        };
      },
    },
    employees: {
      findMany: async ({ where }) => {
        assert.equal(where.company_id, companyA);
        assert.deepEqual(new Set(where.id.in), new Set(['employee-a', employeeB]));
        return [{ id: 'employee-a', first_name: 'A', last_name: 'Employee', employee_code: 'A001' }];
      },
    },
  };

  const result = await service.get(db, companyA, assetA);
  assert.deepEqual(result.allocations.map((row) => row.id), ['allocation-a']);
  assert.equal(result.allocations[0].employee.id, 'employee-a');
});
