'use strict';

const HEX_COLOR = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const TENANT_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function isValidTenantId(value) {
  return typeof value === 'string' && TENANT_ID.test(value);
}

function validateTenantAdminUpdate(input = {}) {
  const errors = [];
  const body = input && typeof input === 'object' && !Array.isArray(input) ? input : {};

  if (body.plan !== undefined) {
    errors.push('Direct plan changes are disabled. Plan changes must use the verified subscription workflow.');
  }

  if (body.maxEmployees !== undefined) {
    const value = Number(body.maxEmployees);
    if (!Number.isSafeInteger(value) || value < 1 || value > 1_000_000) {
      errors.push('Employee limit must be a whole number between 1 and 1,000,000.');
    }
  }

  if (body.planExpiresAt !== undefined) {
    errors.push('Direct plan expiry changes are disabled. Plan renewals must use the verified billing workflow.');
  }

  if (body.adminName !== undefined && String(body.adminName).trim().length > 120) {
    errors.push('Administrator name must be 120 characters or fewer.');
  }

  if (body.adminEmail !== undefined) {
    const email = String(body.adminEmail).trim();
    if (email.length > 254 || (email && !EMAIL.test(email))) {
      errors.push('Enter a valid administrator email address.');
    } else {
      errors.push('Primary administrator email changes must use the verified identity-management workflow.');
    }
  }

  if (body.adminPhone !== undefined) {
    const phone = String(body.adminPhone).trim();
    if (phone.length > 32 || (phone && !/^[+0-9() .-]{6,32}$/.test(phone))) {
      errors.push('Enter a valid administrator phone number.');
    }
  }

  for (const field of ['primaryColor', 'backgroundColor']) {
    if (body[field] !== undefined && body[field] !== null && body[field] !== '') {
      if (!HEX_COLOR.test(String(body[field]).trim())) {
        errors.push(`${field} must be a valid hexadecimal color.`);
      }
    }
  }

  return { valid: errors.length === 0, errors };
}

module.exports = { validateTenantAdminUpdate, isValidTenantId };
