'use strict';

function lookupReference(value, lookup, label) {
  if (value == null || String(value).trim() === '') return null;
  const normalized = String(value).trim().toLowerCase();
  const id = lookup[normalized];
  if (!id) throw new Error(`Unknown ${label} "${String(value).trim()}". Check the exact name before importing.`);
  return id;
}

function resolveEmployeeImportReferences(row, { departments, designations, branches }) {
  return {
    departmentId: lookupReference(row.departmentName, departments, 'department'),
    designationId: lookupReference(row.designationName, designations, 'designation'),
    branchId: lookupReference(row.branchName, branches, 'branch'),
  };
}

module.exports = { resolveEmployeeImportReferences };
