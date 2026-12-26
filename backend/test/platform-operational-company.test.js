'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { resolveOperationalCompanyId } = require('../modules/platform/operationalCompanyResolver');

test('explicit SMTP company selection excludes soft-deleted companies', async () => {
  let query;
  const tenantDb = {
    companies: {
      async findFirst(args) {
        query = args;
        return null;
      },
    },
  };

  await assert.rejects(
    resolveOperationalCompanyId(tenantDb, 'deleted-company-id'),
    { message: 'OPERATIONAL_COMPANY_NOT_FOUND' }
  );
  assert.deepEqual(query, {
    where: { id: 'deleted-company-id', deleted_at: null },
    select: { id: true },
  });
});

test('implicit SMTP company selection counts only non-deleted companies', async () => {
  let query;
  const tenantDb = {
    companies: {
      async findMany(args) {
        query = args;
        return [{ id: 'active-company-id' }];
      },
    },
  };

  assert.equal(await resolveOperationalCompanyId(tenantDb, null), 'active-company-id');
  assert.deepEqual(query, {
    where: { deleted_at: null },
    select: { id: true },
    take: 2,
  });
});

test('implicit SMTP company selection remains ambiguous when multiple live companies exist', async () => {
  const tenantDb = {
    companies: {
      async findMany() {
        return [{ id: 'company-a' }, { id: 'company-b' }];
      },
    },
  };

  await assert.rejects(
    resolveOperationalCompanyId(tenantDb, null),
    { message: 'OPERATIONAL_COMPANY_ID_REQUIRED' }
  );
});
