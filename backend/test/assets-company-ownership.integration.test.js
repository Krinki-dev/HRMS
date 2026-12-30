'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const DATABASE_URL = process.env.OPERATIONAL_RESTRICTED_TEST_DATABASE_URL;

test('asset allocation return rejects a foreign-company employee reference', {
  skip: !DATABASE_URL && 'OPERATIONAL_RESTRICTED_TEST_DATABASE_URL is not configured',
}, async (t) => {
  const { PrismaClient } = require('@prisma/client');
  const db = new PrismaClient({ datasources: { db: { url: DATABASE_URL } } });
  const assets = require('../modules/assets/assets.service');
  t.after(() => db.$disconnect());
  const companyA = await db.companies.create({ data: { name: 'Asset Isolation A' } });
  const companyB = await db.companies.create({ data: { name: 'Asset Isolation B' } });
  const employeeB = await db.employees.create({
    data: { company_id: companyB.id, employee_code: 'ASSET-B-001', first_name: 'Bilal', last_name: 'Khan', status: 'active' },
  });
  const branchA = await db.branches.create({ data: { company_id: companyA.id, name: 'Asset Branch A' } });
  const branchB = await db.branches.create({ data: { company_id: companyB.id, name: 'Asset Branch B' } });
  const assetA = await db.assets.create({
    data: { company_id: companyA.id, name: 'Company A laptop', category: 'laptop', status: 'allocated' },
  });
  const allocation = await db.asset_allocations.create({
    data: { asset_id: assetA.id, employee_id: employeeB.id, allocated_date: new Date() },
  });
  await t.test('asset detail and list hide allocations assigned to a foreign-company employee', async () => {
    const detail = await assets.get(db, companyA.id, assetA.id);
    assert.deepEqual(detail.allocations, []);

    const listed = await assets.list(db, companyA.id);
    const row = listed.data.find((asset) => asset.id === assetA.id);
    assert.ok(row);
    assert.deepEqual(row.allocations, []);
    assert.equal(row.currentHolder, null);
  });

  t.after(async () => {
    await db.asset_allocations.deleteMany({ where: { id: allocation.id } });
    await db.assets.deleteMany({ where: { company_id: companyA.id } });
    await db.branches.deleteMany({ where: { id: { in: [branchA.id, branchB.id] } } });
    await db.employees.deleteMany({ where: { id: employeeB.id } });
    await db.companies.deleteMany({ where: { id: { in: [companyA.id, companyB.id] } } });
  });

  await assert.rejects(
    () => assets.returnAsset(db, companyA.id, assetA.id, {
      returnDate: new Date(),
      conditionAtReturn: 'good',
      deductFromFnF: true,
      deductionAmount: 1000,
    }),
    { message: 'NOT_FOUND' },
  );
  const unchanged = await db.asset_allocations.findUnique({
    where: { id: allocation.id },
    select: { returned_at: true, deduct_from_fnf: true },
  });
  assert.equal(unchanged.returned_at, null);
  assert.equal(unchanged.deduct_from_fnf, false);

  await assert.rejects(
    () => assets.create(db, companyA.id, {
      name: 'Foreign branch asset',
      category: 'laptop',
      branchId: branchB.id,
    }),
    { message: 'NOT_FOUND' },
  );

  const created = await assets.create(db, companyA.id, {
    name: 'Company A branch asset',
    category: 'laptop',
    branchId: branchA.id,
  });
  assert.equal(created.company_id, companyA.id);
  assert.equal(created.branch_id, branchA.id);
});


test('asset FnF recovery requests require a positive whole-rupee amount and start pending Finance review', () => {
  const { normalizeFnFDeductionRequest } = require('../modules/assets/assets.service')._test;
  assert.deepEqual(normalizeFnFDeductionRequest(false, 500), { requested: false, amount: null, status: 'not_requested' });
  assert.deepEqual(normalizeFnFDeductionRequest(true, '1250'), { requested: true, amount: 1250, status: 'pending' });
  assert.throws(() => normalizeFnFDeductionRequest(true, 0), /INVALID_FNF_DEDUCTION_AMOUNT/);
  assert.throws(() => normalizeFnFDeductionRequest(true, '12.5'), /INVALID_FNF_DEDUCTION_AMOUNT/);
  assert.throws(() => normalizeFnFDeductionRequest(true, '1250xyz'), /INVALID_FNF_DEDUCTION_AMOUNT/);
});

test('asset FnF recovery review routes require the dedicated Payroll Finance permission', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const routes = fs.readFileSync(path.join(__dirname, '../modules/assets/assets.routes.js'), 'utf8');
  assert.match(routes, /fnf-recovery\/approve.*checkPermission\('payroll', 'approve_asset_recovery'\)/);
  assert.match(routes, /fnf-recovery\/reject.*checkPermission\('payroll', 'approve_asset_recovery'\)/);
});
