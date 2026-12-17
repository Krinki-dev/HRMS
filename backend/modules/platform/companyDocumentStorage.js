'use strict';

function validateTenantCompanyDocumentObjectKey(tenantId, objectKey) {
  if (typeof tenantId !== 'string' || !tenantId.trim()) return false;
  if (typeof objectKey !== 'string' || !objectKey) return false;
  const prefix = `${tenantId}/company-documents/`;
  return objectKey.startsWith(prefix) && objectKey.length > prefix.length;
}

module.exports = { validateTenantCompanyDocumentObjectKey };
