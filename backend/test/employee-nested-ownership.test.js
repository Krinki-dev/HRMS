'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const extended = require('../modules/employees/employees.extended.service');

const COMPANY_A = 'company-a';
const FOREIGN_EMPLOYEE = 'employee-from-company-b';

function foreignParentDb() {
  return {
    employees: { findFirst: async () => null },
  };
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
