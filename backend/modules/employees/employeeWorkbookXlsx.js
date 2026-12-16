'use strict';

const AdmZip = require('adm-zip');
const MAIN_NS = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const REL_NS = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';

function xmlEscape(value) {
  return String(value).replace(/&/g, '&amp;').replace(/</g, '&lt;')
    .replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');
}

function columnName(index) {
  let number = index + 1;
  let result = '';
  while (number > 0) {
    const remainder = (number - 1) % 26;
    result = String.fromCharCode(65 + remainder) + result;
    number = Math.floor((number - 1) / 26);
  }
  return result;
}

function worksheetXml(rows) {
  const body = rows.map((row, rowIndex) => {
    const cells = row.map((value, columnIndex) => {
      if (value === undefined || value === null || value === '') return '';
      const reference = columnName(columnIndex) + (rowIndex + 1);
      return '<c r="' + reference + '" t="inlineStr"><is><t xml:space="preserve">' +
        xmlEscape(value) + '</t></is></c>';
    }).join('');
    return '<row r="' + (rowIndex + 1) + '">' + cells + '</row>';
  }).join('');
  return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<worksheet xmlns="' + MAIN_NS + '"><sheetData>' + body + '</sheetData></worksheet>';
}

function buildEmployeeWorkbook(schema) {
  if (!schema || !Array.isArray(schema.sheets) || schema.sheets.length === 0) {
    throw new Error('Employee workbook schema is required');
  }
  const definitions = [{
    name: 'Instructions',
    rows: [
      ['Item', 'Details'],
      ['Workbook version', String(schema.version)],
      ['Import key', 'Employee Code links employee detail sheets.'],
      ['Dates', 'Use YYYY-MM-DD format.'],
      ['Sensitive data', 'Do not enter Aadhaar numbers, OTPs, share phrases, passwords, or document images.'],
      ['Identity verification', 'Verification status is determined by HRMS, never by workbook text.'],
      ['Import safety', 'This file is a template only. Upload and commit features are separate workflows.'],
    ],
  }];
  for (const sheet of schema.sheets) {
    const headers = Object.keys(sheet.fields || {});
    if (!headers.length) throw new Error('Workbook sheet has no fields: ' + sheet.name);
    definitions.push({ name: sheet.name, rows: [headers] });
  }

  const zip = new AdmZip();
  const overrides = definitions.map((sheet, index) =>
    '<Override PartName="/xl/worksheets/sheet' + (index + 1) +
    '.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>'
  ).join('');
  const workbookSheets = definitions.map((sheet, index) =>
    '<sheet name="' + xmlEscape(sheet.name) + '" sheetId="' + (index + 1) +
    '" r:id="rId' + (index + 1) + '"/>'
  ).join('');
  const relationships = definitions.map((sheet, index) =>
    '<Relationship Id="rId' + (index + 1) +
    '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet' +
    (index + 1) + '.xml"/>'
  ).join('');

  zip.addFile('[Content_Types].xml', Buffer.from(
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
    '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
    '<Default Extension="xml" ContentType="application/xml"/>' +
    '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
    overrides + '</Types>'
  ));
  zip.addFile('_rels/.rels', Buffer.from(
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>' +
    '</Relationships>'
  ));
  zip.addFile('xl/workbook.xml', Buffer.from(
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<workbook xmlns="' + MAIN_NS + '" xmlns:r="' + REL_NS + '">' +
    '<sheets>' + workbookSheets + '</sheets></workbook>'
  ));
  zip.addFile('xl/_rels/workbook.xml.rels', Buffer.from(
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    relationships + '</Relationships>'
  ));
  definitions.forEach((sheet, index) => {
    zip.addFile('xl/worksheets/sheet' + (index + 1) + '.xml', Buffer.from(worksheetXml(sheet.rows)));
  });
  return zip.toBuffer();
}

module.exports = { buildEmployeeWorkbook };
