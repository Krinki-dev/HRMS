'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const AdmZip = require('adm-zip');
const { EMPLOYEE_WORKBOOK_SCHEMA } = require('../modules/employees/employee-workbook.schema');
const { buildEmployeeWorkbook } = require('../modules/employees/employeeWorkbookXlsx');

test('employee XLSX template contains instructions and every schema sheet', () => {
  const buffer = buildEmployeeWorkbook(EMPLOYEE_WORKBOOK_SCHEMA);
  assert.ok(Buffer.isBuffer(buffer));
  assert.ok(buffer.length > 500);
  const zip = new AdmZip(buffer);
  const workbookXml = zip.getEntry('xl/workbook.xml').getData().toString('utf8');
  assert.match(workbookXml, /name="Instructions"/);
  EMPLOYEE_WORKBOOK_SCHEMA.sheets.forEach((sheet, index) => {
    assert.ok(workbookXml.includes('name="' + sheet.name + '"'));
    const sheetXml = zip.getEntry('xl/worksheets/sheet' + (index + 2) + '.xml');
    assert.ok(sheetXml, 'worksheet missing for ' + sheet.name);
    const xml = sheetXml.getData().toString('utf8');
    for (const field of Object.keys(sheet.fields)) {
      assert.ok(xml.includes(field), 'column missing: ' + field);
    }
  });
});

test('employee XLSX template XML-escapes worksheet names and field headers', () => {
  const buffer = buildEmployeeWorkbook({
    version: 1,
    sheets: [{ name: 'A&B', fields: { 'field<one>': { type: 'string' } } }],
  });
  const zip = new AdmZip(buffer);
  assert.match(zip.getEntry('xl/workbook.xml').getData().toString('utf8'), /A&amp;B/);
  assert.match(zip.getEntry('xl/worksheets/sheet2.xml').getData().toString('utf8'), /field&lt;one&gt;/);
});

test('employee XLSX builder rejects an empty schema', () => {
  assert.throws(() => buildEmployeeWorkbook({ version: 1, sheets: [] }), /schema is required/);
});
