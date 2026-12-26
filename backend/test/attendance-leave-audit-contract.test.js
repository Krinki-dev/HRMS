'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

test('Attendance and Leave audit writers use fields declared by Prisma audit_logs', () => {
  const attendance = fs.readFileSync(path.join(__dirname, '../modules/attendance/attendance.service.js'), 'utf8');
  const leave = fs.readFileSync(path.join(__dirname, '../modules/leave/leave.service.js'), 'utf8');
  const schema = fs.readFileSync(path.join(__dirname, '../prisma/schema.prisma'), 'utf8');
  const auditModel = schema.slice(schema.indexOf('model audit_logs {'), schema.indexOf('\n}', schema.indexOf('model audit_logs {')));

  assert.match(attendance, /new_values:\s+JSON\.stringify\(\{ date, count: results\.saved \}\)/);
  assert.match(leave, /new_values:\s+JSON\.stringify\(\{\s*year, month, periodKey, leaveTypeId: lt\.id,\s*processed: employees\.length, accrued: accruedForType,/);
  assert.doesNotMatch(attendance, /meta:\s+JSON\.stringify\(\{ date, count: results\.saved \}\)/);
  assert.doesNotMatch(leave, /meta:\s+JSON\.stringify\(\{\s*year, month, periodKey, leaveTypeId: lt\.id,/);
  assert.match(auditModel, /new_values\s+String\?/);
  assert.doesNotMatch(auditModel, /\bmeta\b/);
});


test('Attendance manual correction writes an audit event with the required Prisma fields', () => {
  const attendance = fs.readFileSync(path.join(__dirname, '../modules/attendance/attendance.service.js'), 'utf8');
  assert.match(attendance, /tx\.audit_logs\.create\(/);
  assert.match(attendance, /action: 'correction'/);
  assert.match(attendance, /old_values: JSON\.stringify\(/);
  assert.match(attendance, /new_values: JSON\.stringify\(/);
  assert.match(attendance, /correctionReason/);
});
