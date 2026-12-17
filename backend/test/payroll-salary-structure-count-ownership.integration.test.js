'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const DATABASE_URL = process.env.OPERATIONAL_RESTRICTED_TEST_DATABASE_URL;

test('salary structure employee counts exclude foreign-company employees under restricted PostgreSQL role', {
  skip: !DATABASE_URL && 'OPERATIONAL_RESTRICTED_TEST_DATABASE_URL is not configured',
}, async (t) => {
  const { PrismaClient } = require('@prisma/client');
  const db = new PrismaClient({ datasources: { db: { url: DATABASE_URL } } });
  const payroll = require('../modules/payroll/payroll.service');
  t.after(() => db.$disconnect());

  const companyA = await db.companies.create({ data: { name: 'Salary Count Isolation A' } });
  const companyB = await db.companies.create({ data: { name: 'Salary Count Isolation B' } });
  const structureA = await db.salary_structures.create({
    data: { company_id: companyA.id, name: 'Company A Structure', components: '[]' },
  });
  const structureB = await db.salary_structures.create({
    data: { company_id: companyB.id, name: 'Company B Structure', components: '[]' },
  });
  const employeeA = await db.employees.create({
    data: { company_id: companyA.id, employee_code: 'SAL-A-001', first_name: 'Asha', last_name: 'Rao' },
  });
  const employeeB = await db.employees.create({
    data: { company_id: companyB.id, employee_code: 'SAL-B-001', first_name: 'Bilal', last_name: 'Khan' },
  });
  const salaryA = await db.employee_salaries.create({
    data: {
      employee_id: employeeA.id,
      salary_structure_id: structureA.id,
      ctc_annual: 600000,
      basic: 20000,
      hra: 5000,
      gross_monthly: 25000,
      net_monthly: 22000,
      effective_from: new Date('2026-01-01T00:00:00.000Z'),
    },
  });
  const salaryBForeignReference = await db.employee_salaries.create({
    data: {
      employee_id: employeeB.id,
      salary_structure_id: structureA.id,
      ctc_annual: 600000,
      basic: 20000,
      hra: 5000,
      gross_monthly: 25000,
      net_monthly: 22000,
      effective_from: new Date('2026-01-01T00:00:00.000Z'),
    },
  });

  t.after(async () => {
    await db.employee_salaries.deleteMany({ where: { id: { in: [salaryA.id, salaryBForeignReference.id] } } });
    await db.employees.deleteMany({ where: { id: { in: [employeeA.id, employeeB.id] } } });
    await db.salary_structures.deleteMany({ where: { id: { in: [structureA.id, structureB.id] } } });
    await db.companies.deleteMany({ where: { id: { in: [companyA.id, companyB.id] } } });
  });

  const structures = await payroll.listSalaryStructures(db, companyA.id);
  assert.equal(structures.length, 1);
  assert.equal(structures[0].id, structureA.id);
  assert.equal(structures[0]._count.employee_salaries, 1);
});
