'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const employeeService = require('../modules/employees/employees.service');

const COMPANY = 'company-a';
const EMPLOYEE = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';

function transactionDb({ lockRows = [{ id: EMPLOYEE }], documents = {} } = {}) {
  const events = [];
  const tx = {
    $queryRaw: async (strings, ...values) => {
      const sql = strings.join('?');
      events.push({ type: 'lock', sql, values });
      return lockRows;
    },
    employee_documents: {
      findMany: async (args) => { events.push({ type: 'findMany', args }); return documents.rows || []; },
      findFirst: async (args) => { events.push({ type: 'findFirst', args }); return documents.row || { id: 'document-a', employee_id: EMPLOYEE, is_verified: false, file_url: '' }; },
      create: async ({ data }) => { events.push({ type: 'create', data }); return { id: 'document-new', ...data }; },
      updateMany: async (args) => { events.push({ type: 'updateMany', args }); return { count: documents.updateCount ?? 1 }; },
    },
    audit_logs: {
      create: async ({ data }) => { events.push({ type: 'audit', data }); return { id: 'audit-a' }; },
    },
  };
  return {
    events,
    db: { $transaction: async (callback) => callback(tx) },
  };
}

function assertParentLock(event) {
  assert.equal(event.type, 'lock');
  assert.match(event.sql, /company_id = \?/);
  assert.match(event.sql, /deleted_at IS NULL/);
  assert.match(event.sql, /FOR SHARE/);
  assert.deepEqual(event.values, [EMPLOYEE, COMPANY]);
}

test('employee document list holds the company ownership lock before reading children', async () => {
  const { db, events } = transactionDb({ documents: { rows: [{ id: 'document-a', file_url: '' }] } });
  const rows = await employeeService.getDocuments(db, COMPANY, EMPLOYEE, { userId: 'test-actor' });
  assert.equal(rows.length, 1);
  assert.deepEqual(events.map(event => event.type), ['lock', 'findMany', 'audit']);
  assert.equal(events[2].data.action, 'view_sensitive');
  assert.equal(events[2].data.record_type, 'employee_documents');
  assertParentLock(events[0]);
});

test('employee document create holds the company ownership lock in the write transaction', async () => {
  const { db, events } = transactionDb();
  const created = await employeeService.addDocument(db, COMPANY, EMPLOYEE, {
    documentType: 'identity',
    documentName: 'Identity proof',
  });
  assert.equal(created.id, 'document-new');
  assert.deepEqual(events.map(event => event.type), ['lock', 'create']);
  assertParentLock(events[0]);
  assert.equal(events[1].data.employee.connect.id, EMPLOYEE);
});

test('employee document verification locks the parent before child mutation and audit', async () => {
  const { db, events } = transactionDb();
  const result = await employeeService.verifyDocument(db, COMPANY, EMPLOYEE, 'document-a', 'user-a');
  assert.equal(result.isVerified, true);
  assert.deepEqual(events.map(event => event.type), ['lock', 'findFirst', 'updateMany', 'audit']);
  assertParentLock(events[0]);
  assert.deepEqual(events[2].args.where, {
    id: 'document-a',
    employee_id: EMPLOYEE,
    is_verified: false,
    deleted_at: null,
  });
});

test('employee document file lookup locks the parent before loading the child', async () => {
  const { db, events } = transactionDb();
  const document = await employeeService.getDocumentFile(db, COMPANY, EMPLOYEE, 'document-a', { userId: 'test-actor' });
  assert.equal(document.id, 'document-a');
  assert.deepEqual(events.map(event => event.type), ['lock', 'findFirst', 'audit']);
  assert.equal(events[2].data.record_type, 'employee_document_download');
  assertParentLock(events[0]);
});

test('employee document deletion is a conditional write inside the parent lock transaction', async () => {
  const { db, events } = transactionDb();
  const result = await employeeService.deleteDocument(db, COMPANY, EMPLOYEE, 'document-a');
  assert.deepEqual(result, { deleted: true });
  assert.deepEqual(events.map(event => event.type), ['lock', 'findFirst', 'updateMany']);
  assertParentLock(events[0]);
  assert.deepEqual(events[2].args.where, {
    id: 'document-a',
    employee_id: EMPLOYEE,
    deleted_at: null,
  });
});

test('employee document operations fail before child access when the parent lock misses', async () => {
  const operations = [
    (db) => employeeService.getDocuments(db, COMPANY, EMPLOYEE),
    (db) => employeeService.addDocument(db, COMPANY, EMPLOYEE, { documentType: 'identity', documentName: 'ID' }),
    (db) => employeeService.verifyDocument(db, COMPANY, EMPLOYEE, 'document-a', 'user-a'),
    (db) => employeeService.getDocumentFile(db, COMPANY, EMPLOYEE, 'document-a'),
    (db) => employeeService.deleteDocument(db, COMPANY, EMPLOYEE, 'document-a'),
  ];

  for (const operation of operations) {
    const { db, events } = transactionDb({ lockRows: [] });
    await assert.rejects(() => operation(db), { message: 'NOT_FOUND' });
    assert.deepEqual(events.map(event => event.type), ['lock']);
  }
});
