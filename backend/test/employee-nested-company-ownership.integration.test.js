'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const DATABASE_URL = process.env.OPERATIONAL_RESTRICTED_TEST_DATABASE_URL;

test('Employee nested bank and document operations cannot cross company boundaries in PostgreSQL', {
  skip: !DATABASE_URL && 'OPERATIONAL_RESTRICTED_TEST_DATABASE_URL is not configured',
}, async (t) => {
  const { PrismaClient } = require('@prisma/client');
  const db = new PrismaClient({ datasources: { db: { url: DATABASE_URL } } });
  const employees = require('../modules/employees/employees.service');
  t.after(() => db.$disconnect());

  const companyA = await db.companies.create({ data: { name: 'Employee Nested Isolation A' } });
  const companyB = await db.companies.create({ data: { name: 'Employee Nested Isolation B' } });
  const employeeA = await db.employees.create({
    data: { company_id: companyA.id, employee_code: 'NEST-A-001', first_name: 'Asha', last_name: 'Rao', status: 'active' },
  });
  const employeeB = await db.employees.create({
    data: { company_id: companyB.id, employee_code: 'NEST-B-001', first_name: 'Bilal', last_name: 'Khan', status: 'active' },
  });

  const bankB = await employees.addBankAccount(db, companyB.id, employeeB.id, {
    bankName: 'Example Bank',
    accountNumber: '123456789012',
    ifscCode: 'HDFC0123456',
    isPrimary: true,
  });
  const documentB = await employees.addDocument(db, companyB.id, employeeB.id, {
    documentType: 'identity',
    documentName: 'Passport',
    documentNumber: 'P-TEST-001',
    fileName: 'passport.pdf',
    fileUrl: 'https://example.test/private/passport.pdf',
  });

  t.after(async () => {
    await db.employee_bank_accounts.deleteMany({ where: { employee_id: { in: [employeeA.id, employeeB.id] } } });
    await db.employee_documents.deleteMany({ where: { employee_id: { in: [employeeA.id, employeeB.id] } } });
    await db.employees.deleteMany({ where: { id: { in: [employeeA.id, employeeB.id] } } });
    await db.companies.deleteMany({ where: { id: { in: [companyA.id, companyB.id] } } });
  });

  await t.test('Company A cannot create, update or delete bank data for Company B employee', async () => {
    await assert.rejects(
      () => employees.addBankAccount(db, companyA.id, employeeB.id, {
        bankName: 'Unauthorized Bank',
        accountNumber: '999999999999',
        ifscCode: 'ICIC0123456',
      }),
      { message: 'NOT_FOUND' },
    );
    await assert.rejects(
      () => employees.updateBankAccount(db, companyA.id, employeeB.id, bankB.id, { bankName: 'Changed by A' }),
      { message: 'NOT_FOUND' },
    );
    await assert.rejects(
      () => employees.deleteBankAccount(db, companyA.id, employeeB.id, bankB.id),
      { message: 'NOT_FOUND' },
    );

    const unchanged = await db.employee_bank_accounts.findUnique({
      where: { id: bankB.id },
      select: { bank_name: true, deleted_at: true },
    });
    assert.equal(unchanged.bank_name, 'Example Bank');
    assert.equal(unchanged.deleted_at, null);
  });

  await t.test('Company A cannot create, read or delete documents for Company B employee', async () => {
    await assert.rejects(
      () => employees.addDocument(db, companyA.id, employeeB.id, {
        documentType: 'identity',
        documentName: 'Unauthorized',
        fileUrl: 'https://example.test/private/unauthorized.pdf',
      }),
      { message: 'NOT_FOUND' },
    );
    await assert.rejects(
      () => employees.getDocumentFile(db, companyA.id, employeeB.id, documentB.id),
      { message: 'NOT_FOUND' },
    );
    await assert.rejects(
      () => employees.deleteDocument(db, companyA.id, employeeB.id, documentB.id),
      { message: 'NOT_FOUND' },
    );

    const unchanged = await db.employee_documents.findUnique({
      where: { id: documentB.id },
      select: { document_name: true, deleted_at: true },
    });
    assert.equal(unchanged.document_name, 'Passport');
    assert.equal(unchanged.deleted_at, null);
  });

  await t.test('Company A can create bank data for its own employee', async () => {
    const bankA = await employees.addBankAccount(db, companyA.id, employeeA.id, {
      bankName: 'Company A Bank',
      accountNumber: '111122223333',
      ifscCode: 'SBIN0123456',
      isPrimary: true,
    });
    assert.equal(bankA.employee_id, employeeA.id);
    assert.equal(bankA.bank_name, 'Company A Bank');
  });
});
