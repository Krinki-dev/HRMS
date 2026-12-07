'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { getCentralKycRecordCount, getEmployeeCapacity } = require('../modules/platform/adminMetrics');

test('Central KYC metric reads the canonical central_kyc_records table', async () => {
  let sql = '';
  const queryRaw = async (strings) => {
    sql = strings.join('?');
    return [{ total: 12n }];
  };

  const count = await getCentralKycRecordCount(queryRaw);
  assert.match(sql, /FROM central_kyc_records/i);
  assert.equal(count, 12);
});

test('Central KYC metric does not silently turn database failures into zero', async () => {
  const queryRaw = async () => { throw new Error('Central database unavailable'); };
  await assert.rejects(
    getCentralKycRecordCount(queryRaw),
    /Central database unavailable/
  );
});

test('Central KYC metric requires the RLS-scoped query function', async () => {
  await assert.rejects(getCentralKycRecordCount(null), /RLS-scoped query function/);
});

test('employee capacity metric is explicitly a sum of tenant seat limits, not employee headcount', async () => {
  let sql = '';
  const queryRaw = async (strings) => {
    sql = strings.join('?');
    return [{ total: 450n }];
  };

  const capacity = await getEmployeeCapacity(queryRaw);
  assert.match(sql, /SUM\(max_employees\)/i);
  assert.match(sql, /deleted_at IS NULL/i);
  assert.equal(capacity, 450);
});

test('employee capacity metric requires the Central RLS-scoped query function', async () => {
  await assert.rejects(getEmployeeCapacity(null), /RLS-scoped query function/);
});
