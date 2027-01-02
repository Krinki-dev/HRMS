'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const service = require('../modules/assets/assets.service');

const companyA = 'company-a';
const assetA = 'asset-a';
const employeeB = 'employee-b';

test('asset allocation rejects an employee from another company', async () => {
  let createCalled = false;
  const tx = {
    $queryRaw: async () => [],
    assets: {
      findFirst: async () => ({ id: assetA, company_id: companyA, status: 'available', condition: 'good' }),
      updateMany: async () => ({ count: 1 }),
    },
    employees: { findFirst: async ({ where }) => {
      assert.equal(where.company_id, companyA);
      return null;
    } },
    asset_allocations: { findFirst: async () => null, create: async () => { createCalled = true; } },
  };
  const db = { $transaction: async (callback) => callback(tx) };
  await assert.rejects(
    service.allocate(db, companyA, assetA, { employeeId: employeeB }),
    /NOT_FOUND/
  );
  assert.equal(createCalled, false);
});

test('asset deletion refuses an asset owned by another company', async () => {
  let allocationQueried = false;
  let updateCalled = false;
  const tx = {
    assets: {
      findFirst: async ({ where }) => {
        assert.equal(where.company_id, companyA);
        return null;
      },
      updateMany: async () => { updateCalled = true; return { count: 1 }; },
    },
    asset_allocations: { findFirst: async () => { allocationQueried = true; return null; } },
  };
  const db = { $transaction: async (callback) => callback(tx) };
  await assert.rejects(service.remove(db, companyA, assetA), /NOT_FOUND/);
  assert.equal(allocationQueried, false);
  assert.equal(updateCalled, false);
});

test('asset return refuses an asset owned by another company', async () => {
  let allocationQueried = false;
  const db = {
    $transaction: async (callback) => callback({
      assets: { findFirst: async () => null },
      asset_allocations: { findFirst: async () => { allocationQueried = true; return null; } },
    }),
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


test('asset creation rejects a branch from another company before writing', async () => {
  let createCalled = false;
  const db = {
    $transaction: async (callback) => callback({
      branches: { findFirst: async ({ where, select }) => {
        assert.deepEqual(where, {
          id: 'branch-b',
          company_id: companyA,
          is_active: true,
          deleted_at: null,
        });
        assert.deepEqual(select, { id: true });
        return null;
      } },
      assets: { create: async () => { createCalled = true; } },
    }),
  };

  await assert.rejects(
    service.create(db, companyA, {
      name: 'Foreign branch asset',
      category: 'laptop',
      branchId: 'branch-b',
    }),
    /NOT_FOUND/,
  );
  assert.equal(createCalled, false);
});

test('asset creation accepts an active branch owned by the same company', async () => {
  let createData;
  const db = {
    $transaction: async (callback) => callback({
      branches: { findFirst: async ({ where }) => {
        assert.equal(where.company_id, companyA);
        assert.equal(where.is_active, true);
        assert.equal(where.deleted_at, null);
        return { id: 'branch-a' };
      } },
      assets: { create: async ({ data }) => { createData = data; return { id: 'asset-new', ...data }; } },
    }),
  };

  const result = await service.create(db, companyA, {
    name: 'Company A laptop',
    category: 'laptop',
    branchId: 'branch-a',
  });

  assert.equal(result.company_id, companyA);
  assert.equal(createData.branch_id, 'branch-a');
});

test('asset return refuses a corrupted active allocation linked to a foreign employee without writes', async () => {
  let allocationUpdateCalled = false;
  let assetUpdateCalled = false;
  const db = {
    $transaction: async (callback) => callback({
      assets: {
        findFirst: async ({ where }) => {
          assert.deepEqual(where, { id: assetA, company_id: companyA, deleted_at: null });
          return { id: assetA, company_id: companyA, status: 'allocated' };
        },
        updateMany: async () => { assetUpdateCalled = true; return { count: 1 }; },
      },
      asset_allocations: {
        findFirst: async ({ where }) => {
          assert.deepEqual(where, { asset_id: assetA, returned_at: null });
          return { id: 'allocation-foreign', employee_id: employeeB };
        },
        updateMany: async () => { allocationUpdateCalled = true; return { count: 1 }; },
      },
      employees: { findFirst: async ({ where }) => {
        assert.deepEqual(where, { id: employeeB, company_id: companyA, deleted_at: null });
        return null;
      } },
    }),
  };

  await assert.rejects(service.returnAsset(db, companyA, assetA, {}), /NOT_FOUND/);
  assert.equal(allocationUpdateCalled, false);
  assert.equal(assetUpdateCalled, false);
});


test('asset return commits allocation and asset status changes together', async () => {
  const state = { allocationReturned: false, assetStatus: 'allocated' };
  const tx = {
    assets: {
      findFirst: async ({ where }) => {
        assert.deepEqual(where, { id: assetA, company_id: companyA, deleted_at: null });
        return { id: assetA, status: state.assetStatus };
      },
      updateMany: async ({ where, data }) => {
        assert.deepEqual(where, { id: assetA, company_id: companyA, deleted_at: null, status: 'allocated' });
        if (state.assetStatus !== 'allocated') return { count: 0 };
        state.assetStatus = data.status;
        return { count: 1 };
      },
    },
    asset_allocations: {
      findFirst: async () => ({ id: 'allocation-a', employee_id: 'employee-a' }),
      updateMany: async ({ where, data }) => {
        assert.deepEqual(where, {
          id: 'allocation-a',
          asset_id: assetA,
          employee_id: 'employee-a',
          returned_at: null,
        });
        if (state.allocationReturned) return { count: 0 };
        state.allocationReturned = true;
        assert.ok(data.returned_at instanceof Date);
        return { count: 1 };
      },
    },
    employees: {
      findFirst: async ({ where }) => {
        assert.deepEqual(where, { id: 'employee-a', company_id: companyA, deleted_at: null });
        return { id: 'employee-a' };
      },
    },
  };
  const db = {
    $transaction: async (callback) => {
      const snapshot = { ...state };
      try {
        return await callback(tx);
      } catch (error) {
        Object.assign(state, snapshot);
        throw error;
      }
    },
  };

  const result = await service.returnAsset(db, companyA, assetA, { conditionAtReturn: 'good' });
  assert.deepEqual(result, { returned: true, fnfRecovery: { status: 'not_requested', amount: 0 } });
  assert.deepEqual(state, { allocationReturned: true, assetStatus: 'available' });
});

test('asset return rolls back allocation update when the asset state changes concurrently', async () => {
  const state = { allocationReturned: false, assetStatus: 'allocated' };
  const tx = {
    assets: {
      findFirst: async () => ({ id: assetA, status: 'allocated' }),
      updateMany: async () => ({ count: 0 }),
    },
    asset_allocations: {
      findFirst: async () => ({ id: 'allocation-a', employee_id: 'employee-a' }),
      updateMany: async () => {
        state.allocationReturned = true;
        return { count: 1 };
      },
    },
    employees: { findFirst: async () => ({ id: 'employee-a' }) },
  };
  const db = {
    $transaction: async (callback) => {
      const snapshot = { ...state };
      try {
        return await callback(tx);
      } catch (error) {
        Object.assign(state, snapshot);
        throw error;
      }
    },
  };

  await assert.rejects(service.returnAsset(db, companyA, assetA, { conditionAtReturn: 'good' }), /ASSET_STATE_CHANGED/);
  assert.deepEqual(state, { allocationReturned: false, assetStatus: 'allocated' });
});

test('asset allocation rejects an allocator user from another company before writing', async () => {
  let createCalled = false;
  const tx = {
    $queryRaw: async () => [],
    assets: { findFirst: async () => ({ id: assetA, company_id: companyA, status: 'available', condition: 'good' }) },
    employees: { findFirst: async () => ({ id: 'employee-a' }) },
    users: { findFirst: async ({ where }) => {
      assert.deepEqual(where, { id: 'user-b', company_id: companyA, is_active: true, deleted_at: null });
      return null;
    } },
    asset_allocations: { findFirst: async () => null, create: async () => { createCalled = true; } },
  };
  const db = { $transaction: async (callback) => callback(tx) };
  await assert.rejects(service.allocate(db, companyA, assetA, { employeeId: 'employee-a', allocatedBy: 'user-b' }), /NOT_FOUND/);
  assert.equal(createCalled, false);
});

test('asset allocation accepts an active allocator from the same company', async () => {
  let createData;
  const tx = {
    $queryRaw: async () => [],
    assets: { findFirst: async () => ({ id: assetA, company_id: companyA, status: 'available', condition: 'good' }), updateMany: async () => ({ count: 1 }) },
    employees: { findFirst: async () => ({ id: 'employee-a' }) },
    users: { findFirst: async ({ where }) => {
      assert.deepEqual(where, { id: 'user-a', company_id: companyA, is_active: true, deleted_at: null });
      return { id: 'user-a' };
    } },
    asset_allocations: { findFirst: async () => null, create: async ({ data }) => { createData = data; return data; } },
  };
  const db = { $transaction: async (callback) => callback(tx) };
  await service.allocate(db, companyA, assetA, { employeeId: 'employee-a', allocatedBy: 'user-a' });
  assert.equal(createData.allocated_by, 'user-a');
});

test('FnF recovery request rejects a requester user from another company before allocation update', async () => {
  let updateCalled = false;
  const tx = {
    assets: { findFirst: async () => ({ id: assetA, status: 'allocated' }) },
    asset_allocations: { findFirst: async () => ({ id: 'allocation-a', employee_id: 'employee-a' }) },
    employees: { findFirst: async () => ({ id: 'employee-a' }) },
    users: { findFirst: async ({ where }) => {
      assert.deepEqual(where, { id: 'user-b', company_id: companyA, is_active: true, deleted_at: null });
      return null;
    } },
    asset_allocations_update_placeholder: {},
  };
  tx.asset_allocations.updateMany = async () => { updateCalled = true; return { count: 1 }; };
  const db = { $transaction: async (callback) => callback(tx) };
  await assert.rejects(
    service.returnAsset(db, companyA, assetA, { conditionAtReturn: 'good', deductFromFnF: true, deductionAmount: 100, actorId: 'user-b' }),
    /NOT_FOUND/
  );
  assert.equal(updateCalled, false);
});
