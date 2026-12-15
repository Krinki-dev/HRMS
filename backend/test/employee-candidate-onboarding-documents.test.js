'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const minio = require('../shared/utils/minio');
const employeeService = require('../modules/employees/employees.service');

function createDb({ employee = { id: 'employee-1' }, rows = [], auditError = null } = {}) {
  const calls = { employeeFind: null, documentsFind: null, audit: null };
  return {
    calls,
    employees: {
      findFirst: async (args) => {
        calls.employeeFind = args;
        return employee;
      },
    },
    candidate_documents: {
      findMany: async (args) => {
        calls.documentsFind = args;
        return rows;
      },
    },
    audit_logs: {
      create: async (args) => {
        calls.audit = args;
        if (auditError) throw auditError;
        return { id: 'audit-1' };
      },
    },
  };
}

test('candidate onboarding documents are company-scoped, short-lived and audited', async () => {
  const originalPresign = minio.getPresignedUrl;
  const presignCalls = [];
  minio.getPresignedUrl = async (...args) => {
    presignCalls.push(args);
    return 'https://private.example/signed-document';
  };

  try {
    const db = createDb({
      rows: [{
        id: 'document-1',
        company_id: 'company-1',
        employee_id: 'employee-1',
        original_name: 'identity.pdf',
        object_key: 'company-1/candidate-documents/file-1.pdf',
        mime_type: 'application/pdf',
        size_bytes: 1024,
        created_at: new Date('2026-12-01T10:00:00.000Z'),
      }],
    });

    const result = await employeeService.getCandidateOnboardingDocuments(
      db, 'company-1', 'employee-1', { userId: 'hr-user-1', ip: '127.0.0.1' }
    );

    assert.equal(db.calls.employeeFind.where.company_id, 'company-1');
    assert.deepEqual(db.calls.documentsFind.where, {
      company_id: 'company-1',
      employee_id: 'employee-1',
    });
    assert.deepEqual(presignCalls, [[
      'company-1/candidate-documents/file-1.pdf', 300,
    ]]);
    assert.equal(result[0].fileName, 'identity.pdf');
    assert.equal(result[0].downloadUrl, 'https://private.example/signed-document');
    assert.equal(db.calls.audit.data.company_id, 'company-1');
    assert.equal(db.calls.audit.data.user_id, 'hr-user-1');
    assert.equal(db.calls.audit.data.action, 'view_sensitive');
    assert.equal(db.calls.audit.data.record_type, 'candidate_onboarding_documents');
    assert.equal(db.calls.audit.data.ip_address, '127.0.0.1');
  } finally {
    minio.getPresignedUrl = originalPresign;
  }
});

test('candidate onboarding documents reject employees outside the company', async () => {
  const db = createDb({ employee: null });
  await assert.rejects(
    employeeService.getCandidateOnboardingDocuments(db, 'company-2', 'employee-1'),
    /NOT_FOUND/
  );
  assert.equal(db.calls.documentsFind, null);
  assert.equal(db.calls.audit, null);
});

test('candidate onboarding documents reject object keys outside the company prefix', async () => {
  const db = createDb({
    rows: [{
      id: 'document-2',
      object_key: 'company-other/candidate-documents/file.pdf',
      original_name: 'foreign.pdf',
      mime_type: 'application/pdf',
      size_bytes: 100,
      created_at: new Date(),
    }],
  });

  await assert.rejects(
    employeeService.getCandidateOnboardingDocuments(db, 'company-1', 'employee-1'),
    /DOCUMENT_STORAGE_OWNERSHIP_INVALID/
  );
  assert.equal(db.calls.audit, null);
});

test('candidate onboarding document access fails closed when audit logging fails', async () => {
  const originalPresign = minio.getPresignedUrl;
  minio.getPresignedUrl = async () => 'https://private.example/signed-document';

  try {
    const db = createDb({
      rows: [{
        id: 'document-3',
        object_key: 'company-1/candidate-documents/file.pdf',
        original_name: 'proof.pdf',
        mime_type: 'application/pdf',
        size_bytes: 100,
        created_at: new Date(),
      }],
      auditError: new Error('audit database unavailable'),
    });

    await assert.rejects(
      employeeService.getCandidateOnboardingDocuments(db, 'company-1', 'employee-1'),
      /DOCUMENT_ACCESS_AUDIT_FAILED/
    );
    assert.ok(db.calls.audit);
  } finally {
    minio.getPresignedUrl = originalPresign;
  }
});
