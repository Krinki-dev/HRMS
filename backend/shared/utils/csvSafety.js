'use strict';

// Spreadsheet-safe CSV cell encoding. CSV quoting alone does not prevent
// spreadsheet formula execution when a cell begins with =, +, -, or @.
// Prefix dangerous cells with an apostrophe before applying RFC-style quoting.
function escapeCsvCell(value) {
  const text = value == null ? '' : String(value);
  const formulaLike = /^[\\u0000-\\u0020\\uFEFF]*[=+\\-@]/.test(text);
  const controlPrefixed = /^[\\t\\r\\n]/.test(text);
  const safe = formulaLike || controlPrefixed ? `'${text}` : text;
  return `"${safe.replace(/"/g, '""')}"`;
}

module.exports = { escapeCsvCell };
