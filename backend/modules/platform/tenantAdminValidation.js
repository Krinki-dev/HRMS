'use strict';

const PLAN_SLUG = /^[a-z0-9][a-z0-9-]{0,39}$/;
const HEX_COLOR = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function validateTenantAdminUpdate(input = {}, { planSlugs } = {}) {
  const errors = [];
  const body = input && typeof input === 'object' && !Array.isArray(input) ? input : {};

  if (body.plan !== undefined) {
    const plan = String(body.plan).trim().toLowerCase();
    if (!PLAN_SLUG.test(plan)) errors.push('Plan must be a valid plan slug.');
    else if (Array.isArray(planSlugs) && !planSlugs.includes(plan)) errors.push('Selected plan does not exist in the platform plan catalogue.');
  }

  if (body.maxEmployees !== undefined) {
    const value = Number(body.maxEmployees);
    if (!Number.isSafeInteger(value) || value < 1 || value > 1_000_000) {
      errors.push('Employee limit must be a whole number between 1 and 1,000,000.');
    }
  }

  if (body.planExpiresAt !== undefined && body.planExpiresAt !== null && body.planExpiresAt !== '') {
    const value = new Date(body.planExpiresAt);
    if (Number.isNaN(value.getTime())) errors.push('Plan expiry must be a valid date.');
  }

  if (body.adminName !== undefined && String(body.adminName).trim().length > 120) {
    errors.push('Administrator name must be 120 characters or fewer.');
  }

  if (body.adminEmail !== undefined) {
    const email = String(body.adminEmail).trim();
    if (email.length > 254 || (email && !EMAIL.test(email))) {
      errors.push('Enter a valid administrator email address.');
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

module.exports = { validateTenantAdminUpdate };
