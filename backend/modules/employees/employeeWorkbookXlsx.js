'use strict';

const AdmZip = require('adm-zip');
const path = require('path');
const { XMLParser } = require('fast-xml-parser');

const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;
const MAX_ARCHIVE_BYTES = 30 * 1024 * 1024;
const MAX_ARCHIVE_ENTRIES = 100;
const MAX_SHEET_ROWS = 5000;
const XML_NS = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const REL_NS = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '@_',
  parseAttributeValue: false,
  trimValues: true,
});

function asArray(value) {
  if (value === undefined || value === null) return [];
  return Array.isArray(value) ? value : [value];
}

function xmlEscape(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function columnName(index) {
  let n = index + 1;
  let name = '';
  while (n > 0) {
    const remainder = (n - 1) % 26;
    name = String.fromCharCode(65 + remainder) + name;
    n = Math.floor((n - 1) / 26);
  }
  return name;
}

function columnIndex(cellReference) {
  const letters = String(cellReference || '').match(/^[A-Z]+/i)?.[0];
  if (!letters) throw new Error('Invalid XLSX cell reference');
  let index = 0;
  for (const letter of letters.toUpperCase()) index = index * 26 + letter.charCodeAt(0) - 64;
  return index - 1;
}

function cellXml(reference, value) {
  if (value === undefined || value === null || value === '') return '';
  return `<c r="${reference}" t="inlineStr"><is><t xml:space="preserve">${xmlEscape(value)}</t></is></c>`;
}

function worksheetXml(rows) {
  const body = rows.map((row, rowIndex) => {
    const cells = row.map((value, colIndex) => cellXml(`${columnName(colIndex)}${rowIndex + 1}`, value)).join('');
    return `<row r="${rowIndex + 1}">${cells}</row>`;
  }).join('');
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="${XML_NS}"><sheetData>${body}</sheetData></worksheet>`;
}

const SAMPLE_EMPLOYEE_CODE = 'EMP-SAMPLE-001';
const SAMPLE_ROWS = Object.freeze({
  Employees: [{
    employeeCode: SAMPLE_EMPLOYEE_CODE, firstName: 'Asha', lastName: 'Sharma',
    dateOfJoining: '2026-01-15', employmentType: 'full_time',
  }],
  ContactDetails: [{
    employeeCode: SAMPLE_EMPLOYEE_CODE, phone: '9999999999',
    personalEmail: 'asha@example.test', emergencyContactName: 'Sample Contact',
    emergencyContactPhone: '8888888888', emergencyContactRel: 'Sibling',
  }],
  Addresses: [{
    employeeCode: SAMPLE_EMPLOYEE_CODE, addressType: 'local', houseNo: '12',
    street: 'Sample Road', villageCity: 'Deoli', district: 'Delhi',
    state: 'Delhi', country: 'India', pincode: '110001',
  }],
  Family: [{
    employeeCode: SAMPLE_EMPLOYEE_CODE, name: 'Sample Family Member',
    relationship: 'spouse', isDependent: 'true', isNominee: 'false',
  }],
  Education: [{
    employeeCode: SAMPLE_EMPLOYEE_CODE, eduLevel: 'graduate',
    institutionName: 'Sample University', passingYear: '2020',
  }],
  PreviousEmployment: [{
    employeeCode: SAMPLE_EMPLOYEE_CODE, isFresher: 'true',
  }],
});

function buildEmployeeWorkbook(schema, suppliedSheets = SAMPLE_ROWS, options = {}) {
  if (!schema || !Array.isArray(schema.sheets) || schema.sheets.length === 0) throw new Error('Employee workbook schema is required');
  const includeInstructions = options.includeInstructions !== false;
  const sheetDefinitions = [];
  if (includeInstructions) {
    sheetDefinitions.push({
      name: 'Instructions',
      rows: [
        ['Item', 'Details'],
        ['Workbook version', String(schema.version)],
        ['Import key', 'Employee Code links all employee detail sheets.'],
        ['Sample row', 'Delete or replace EMP-SAMPLE-001 before importing.'],
        ['Dates', 'Use YYYY-MM-DD format.'],
        ['Sensitive data', 'Do not enter Aadhaar number, OTP, share phrase, PAN, bank credentials, disability/medical evidence, or document images.'],
        ['Bank details', 'BankDetails is omitted by default and requires a separate sensitive-data permission.'],
        ['Identity verification', 'Aadhaar verification status is determined by the HRMS server, never by workbook text.'],
        ['Read-only sheets', 'Keep IdentityVerification, EmploymentLifecycle, DocumentsIndex, and ReferenceData empty; these are handled by separate authorized workflows.'],
        ['Create-only rule', 'Existing employee and child records are never overwritten. Duplicate employee codes or duplicate address types are rejected and the entire import rolls back.'],
        ['Workbook limits', 'A single commit supports up to 1,000 employees and 5,000 total data rows. XLSX export includes up to 2,000 matching employees.'],
        ['Employment lifecycle', 'Do not import transfers, exits, rehires, status changes, date of leaving, or confirmation dates through this workbook.'],
        ['Supported import sheets', 'Employees, ContactDetails, Addresses, Family, Education and PreviousEmployment. Each detail row must reference an Employee Code in this workbook.'],
        ['Date of joining', 'Date of Joining can be set for create-only imports and newly created upsert rows; it cannot be changed for existing employees.'],
        ['Update-only', 'Updates existing employees only. Child rows must retain their Record ID from Export XLSX. A different user with Employees Edit permission approves and commits.'],
        ['Upsert', 'Creates missing employees and updates Employee Code matches. Child rows update by Record ID; rows without Record ID are matched by defined employee-scoped natural keys or created when no match exists. A different user approves and commits.'],
        ['Record IDs', 'Export XLSX includes Record IDs for Addresses, Family, Education and PreviousEmployment. Keep these IDs when updating existing child rows.'],
        ['Blank cells', 'Blank optional employee and child-detail values preserve existing values during update/upsert. Use the employee edit screen to clear a value.'],
        ['Import safety', 'Create-only, update-only and upsert are committed atomically. Update/upsert requires a different user with Employees Edit permission; approval expires after 15 minutes.']
      ],
    });
  }

  for (const definition of schema.sheets) {
    if (definition.name === 'BankDetails' && options.includeBankDetails !== true) continue;
    const headers = Object.keys(definition.fields);
    const dataRows = asArray(suppliedSheets?.[definition.name]).map((row) =>
      headers.map((field) => row?.[field] ?? ''),
    );
    sheetDefinitions.push({ name: definition.name, rows: [headers, ...dataRows] });
  }

  const zip = new AdmZip();
  const sheetOverrides = sheetDefinitions.map((sheet, index) =>
    `<Override PartName="/xl/worksheets/sheet${index + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`,
  ).join('');
  const workbookSheets = sheetDefinitions.map((sheet, index) =>
    `<sheet name="${xmlEscape(sheet.name)}" sheetId="${index + 1}" r:id="rId${index + 1}"/>`,
  ).join('');
  const relationships = sheetDefinitions.map((sheet, index) =>
    `<Relationship Id="rId${index + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${index + 1}.xml"/>`,
  ).join('');

  zip.addFile('[Content_Types].xml', Buffer.from(
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>${sheetOverrides}</Types>`,
  ));
  zip.addFile('_rels/.rels', Buffer.from(
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>',
  ));
  zip.addFile('xl/workbook.xml', Buffer.from(
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="${XML_NS}" xmlns:r="${REL_NS}"><sheets>${workbookSheets}</sheets></workbook>`,
  ));
  zip.addFile('xl/_rels/workbook.xml.rels', Buffer.from(
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${relationships}</Relationships>`,
  ));
  sheetDefinitions.forEach((sheet, index) => {
    zip.addFile(`xl/worksheets/sheet${index + 1}.xml`, Buffer.from(worksheetXml(sheet.rows)));
  });
  return zip.toBuffer();
}

function readZipEntry(zip, name, required = true) {
  const entry = zip.getEntry(name);
  if (!entry) {
    if (required) throw new Error(`XLSX is missing ${name}`);
    return null;
  }
  return entry.getData().toString('utf8');
}

function richText(value) {
  if (value === undefined || value === null) return '';
  if (typeof value === 'string') return value;
  const textValue = (part) => {
    if (part === undefined || part === null) return '';
    if (typeof part === 'string' || typeof part === 'number') return String(part);
    if (typeof part === 'object') return String(part['#text'] ?? part['#cdata'] ?? '');
    return '';
  };
  if (value.t !== undefined) return textValue(value.t);
  return asArray(value.r).map((run) => textValue(run?.t)).join('');
}

function parseSharedStrings(xml) {
  if (!xml) return [];
  const doc = parser.parse(xml);
  return asArray(doc.sst?.si).map(richText);
}

function dateStyleIndexes(stylesXml) {
  if (!stylesXml) return new Set();
  const doc = parser.parse(stylesXml).styleSheet || {};
  const customDateFormats = new Set(asArray(doc.numFmts?.numFmt)
    .filter((format) => /[dmy]/i.test(String(format?.['@_formatCode'] || '').replace(/"[^"]*"/g, '')))
    .map((format) => Number(format['@_numFmtId'])));
  const builtInDateFormats = new Set([14, 15, 16, 17, 18, 19, 20, 21, 22, 45, 46, 47]);
  return new Set(asArray(doc.cellXfs?.xf).reduce((indexes, xf, index) => {
    const formatId = Number(xf?.['@_numFmtId']);
    if (builtInDateFormats.has(formatId) || customDateFormats.has(formatId)) indexes.push(index);
    return indexes;
  }, []));
}

function excelSerialToIso(value) {
  const serial = Number(value);
  if (!Number.isFinite(serial) || serial < 1 || serial > 2958465) return value;
  return new Date(Date.UTC(1899, 11, 30) + Math.round(serial * 86400000)).toISOString().slice(0, 10);
}

function readCell(cell, sharedStrings, dateStyles) {
  if (cell.f !== undefined) return { formula: true };
  const type = cell['@_t'];
  const value = cell.v;
  if (type === 'inlineStr') return richText(cell.is);
  if (type === 's') return sharedStrings[Number(value)] ?? '';
  if (type === 'b') return String(value) === '1';
  if (type === 'e') return { error: String(value || 'XLSX_CELL_ERROR') };
  if (type === 'str' || type === 'd') return value === undefined ? '' : String(value);
  if (value === undefined || value === null || value === '') return '';
  if (dateStyles.has(Number(cell['@_s']))) return excelSerialToIso(value);
  const numeric = Number(value);
  return Number.isFinite(numeric) ? numeric : String(value);
}

function parseWorksheet(xml, sharedStrings, dateStyles) {
  const doc = parser.parse(xml).worksheet;
  const rows = asArray(doc?.sheetData?.row);
  if (!rows.length) throw new Error('XLSX worksheet is missing its header row');
  if (rows.length > MAX_SHEET_ROWS + 1) throw new Error(`Worksheet exceeds ${MAX_SHEET_ROWS} data rows`);

  const cellRows = rows.map((row) => {
    const values = new Map();
    for (const cell of asArray(row.c)) {
      const index = columnIndex(cell['@_r']);
      values.set(index, readCell(cell, sharedStrings, dateStyles));
    }
    return values;
  });
  const headerCells = cellRows[0];
  const maxColumn = Math.max(-1, ...headerCells.keys());
  const headers = Array.from({ length: maxColumn + 1 }, (_, index) => String(headerCells.get(index) ?? '').trim());
  const seenHeaders = new Set();
  headers.forEach((header) => {
    if (!header) throw new Error('XLSX worksheet has a blank column header');
    if (seenHeaders.has(header)) throw new Error(`Duplicate XLSX column header: ${header}`);
    seenHeaders.add(header);
  });

  const output = [];
  for (let rowIndex = 1; rowIndex < cellRows.length; rowIndex += 1) {
    const values = cellRows[rowIndex];
    const record = {};
    let hasValue = false;
    headers.forEach((header, index) => {
      const value = values.has(index) ? values.get(index) : '';
      record[header] = value;
      if (value !== '') hasValue = true;
    });
    if (hasValue) {
      record._rowNum = rowIndex + 1;
      output.push(record);
    }
  }
  return output;
}

function parseEmployeeWorkbook(buffer, schema) {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) throw new Error('A non-empty XLSX file is required');
  if (buffer.length > MAX_UPLOAD_BYTES) throw new Error('XLSX file exceeds the 10 MB upload limit');
  const zip = new AdmZip(buffer);
  const entries = zip.getEntries();
  if (!entries.length || entries.length > MAX_ARCHIVE_ENTRIES) throw new Error('XLSX archive has an invalid entry count');
  let expandedBytes = 0;
  for (const entry of entries) {
    if (entry.entryName.includes('..') || entry.entryName.includes('\\')) throw new Error('XLSX archive contains an unsafe path');
    expandedBytes += Number(entry.header?.size || 0);
    if (expandedBytes > MAX_ARCHIVE_BYTES) throw new Error('XLSX expanded content exceeds the 30 MB limit');
  }

  const workbook = parser.parse(readZipEntry(zip, 'xl/workbook.xml')).workbook;
  const relDoc = parser.parse(readZipEntry(zip, 'xl/_rels/workbook.xml.rels'));
  const relationships = asArray(relDoc.Relationships?.Relationship);
  const sharedStrings = parseSharedStrings(readZipEntry(zip, 'xl/sharedStrings.xml', false));
  const dateStyles = dateStyleIndexes(readZipEntry(zip, 'xl/styles.xml', false));
  const sheetDefinitions = asArray(workbook?.sheets?.sheet);
  if (!sheetDefinitions.length || sheetDefinitions.length > 30) throw new Error('XLSX workbook has an invalid worksheet count');

  const sheets = {};
  for (const sheet of sheetDefinitions) {
    const name = String(sheet['@_name'] || '').trim();
    const relationId = sheet['@_r:id'] || sheet['@_id'];
    const relation = relationships.find((item) => item['@_Id'] === relationId);
    if (!name || !relation || relation['@_TargetMode'] === 'External') throw new Error('XLSX worksheet relationship is invalid');
    let target = String(relation['@_Target'] || '');
    target = target.startsWith('/') ? target.slice(1) : path.posix.join('xl', target);
    target = path.posix.normalize(target);
    if (!target.startsWith('xl/worksheets/') || target.includes('..')) throw new Error('XLSX worksheet path is invalid');
    const rows = parseWorksheet(readZipEntry(zip, target), sharedStrings, dateStyles);
    if (name !== 'Instructions') {
      const definition = schema.sheets.find((item) => item.name === name);
      if (definition) {
        const headerDoc = parser.parse(readZipEntry(zip, target)).worksheet;
        const headerRow = asArray(headerDoc?.sheetData?.row)[0];
        const headers = new Set(asArray(headerRow?.c).map((cell) => {
          const column = columnIndex(cell['@_r']);
          return String(readCell(cell, sharedStrings, dateStyles) ?? '').trim();
        }).filter(Boolean));
        for (const [field, rule] of Object.entries(definition.fields)) {
          if (rule.required && !headers.has(field)) throw new Error(`Worksheet ${name} is missing required column ${field}`);
        }
      }
      sheets[name] = rows;
    }
  }

  const knownSheets = new Set(schema.sheets.map((sheet) => sheet.name));
  for (const name of Object.keys(sheets)) {
    if (!knownSheets.has(name)) throw new Error(`Unknown worksheet: ${name}`);
  }
  return { sheets, rowCount: Object.values(sheets).reduce((sum, rows) => sum + rows.length, 0) };
}

module.exports = {
  MAX_UPLOAD_BYTES,
  buildEmployeeWorkbook,
  parseEmployeeWorkbook,
};
