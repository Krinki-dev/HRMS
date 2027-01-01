'use strict';

function normalizeOtpScope(tenantId, companyId, email) {
  if (typeof tenantId !== 'string' || !tenantId.trim()) throw new Error('OTP tenant context is required');
  if (typeof companyId !== 'string' || !companyId.trim()) throw new Error('OTP company context is required');
  if (typeof email !== 'string' || !email.trim()) throw new Error('OTP email is required');
  return { tenantId: tenantId.trim().toLowerCase(), companyId: companyId.trim().toLowerCase(), email: email.trim().toLowerCase() };
}

function buildOtpIdentifier(tenantId, companyId, email) {
  const scope = normalizeOtpScope(tenantId, companyId, email);
  return `tenant:${scope.tenantId}:company:${scope.companyId}:email:${scope.email}`;
}

function buildOtpScope(tenantId, companyId, email) {
  const scope = normalizeOtpScope(tenantId, companyId, email);
  return {
    tenant_id: scope.tenantId,
    company_id: scope.companyId,
    identifier: `tenant:${scope.tenantId}:company:${scope.companyId}:email:${scope.email}`,
  };
}

module.exports = { buildOtpIdentifier, buildOtpScope };
