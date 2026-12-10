'use strict';

const SECTION_KEYS = {
  Platform: new Set(['platformName', 'primaryDomain', 'supportEmail', 'trialDays']),
  Theme: new Set([
    'primaryColor', 'primaryColorHover', 'backgroundColor', 'secondaryBackgroundColor',
    'surfaceColor', 'textColor', 'textSecondaryColor', 'borderColor', 'sidebarColor',
    'topbarColor', 'accentSoft', 'successColor', 'warningColor', 'dangerColor',
  ]),
  'Email / SMTP': new Set(['smtpHost', 'smtpPort', 'smtpUser', 'smtpPass', 'smtpFrom', 'smtpSecure']),
  'SMS gateway': new Set(['smsProvider', 'smsApiKey', 'smsSenderId']),
  'GST settings': new Set(['gstScrapeMode', 'gstCacheDays', 'gstApiKey']),
  Security: new Set(['jwtExpiry', 'maxLoginAttempts', 'rateLimit']),
  Marketing: new Set([
    'heroHeading', 'heroSubhead', 'ctaText', 'ctaUrl', 'ctaSub', 'features', 'testimonials',
    'bottomCtaHeading', 'bottomCtaSubhead', 'bottomCtaPrimaryText', 'bottomCtaPrimaryUrl',
    'bottomCtaSecondaryText', 'bottomCtaSecondaryUrl', 'bottomCtaContactText', 'bottomCtaContactUrl',
  ]),
};

function invalid(message) {
  const error = new Error(message);
  error.status = 400;
  return error;
}

function validateNested(value, depth = 0) {
  if (depth > 6) throw invalid('Settings payload is nested too deeply.');
  if (value === null || typeof value === 'boolean') return;
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) throw invalid('Settings numbers must be finite.');
    return;
  }
  if (typeof value === 'string') {
    if (value.length > 2000) throw invalid('Settings text fields must be 2000 characters or fewer.');
    return;
  }
  if (Array.isArray(value)) {
    if (value.length > 50) throw invalid('Settings arrays may contain at most 50 entries.');
    value.forEach((item) => validateNested(item, depth + 1));
    return;
  }
  if (typeof value === 'object') {
    const entries = Object.entries(value);
    if (entries.length > 50) throw invalid('Nested settings objects may contain at most 50 fields.');
    for (const [key, entry] of entries) {
      if (!/^[a-zA-Z][a-zA-Z0-9_]{0,79}$/.test(key) || ['__proto__', 'prototype', 'constructor'].includes(key)) {
        throw invalid('Settings contain an invalid property name.');
      }
      validateNested(entry, depth + 1);
    }
    return;
  }
  throw invalid('Settings values must be JSON-compatible.');
}

function validatePlatformSettingsUpdate(section, values) {
  const allowed = SECTION_KEYS[section];
  if (!allowed) throw invalid('Unsupported platform settings section.');
  if (!values || typeof values !== 'object' || Array.isArray(values)) {
    throw invalid('Settings values must be an object.');
  }

  const entries = Object.entries(values);
  if (!entries.length || entries.length > allowed.size) {
    throw invalid('Settings update must contain a bounded set of fields.');
  }
  for (const [key, value] of entries) {
    if (!allowed.has(key)) throw invalid(`Unsupported field for ${section}: ${key}.`);
    validateNested(value);
  }

  const urlFields = ['ctaUrl', 'bottomCtaPrimaryUrl', 'bottomCtaSecondaryUrl', 'bottomCtaContactUrl'];
  for (const field of urlFields) {
    if (values[field] === undefined || values[field] === '') continue;
    const url = String(values[field]);
    if (!(url.startsWith('/') && !url.startsWith('//')) && !/^https:\/\//i.test(url)) {
      throw invalid(`${field} must be a relative path or HTTPS URL.`);
    }
  }

  if (values.primaryDomain !== undefined && values.primaryDomain !== '') {
    if (!/^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/i.test(String(values.primaryDomain))) {
      throw invalid('Primary domain must be a valid hostname without a URL scheme.');
    }
  }
  if (values.supportEmail !== undefined && values.supportEmail !== '' &&
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(values.supportEmail))) {
    throw invalid('Support email is invalid.');
  }
  for (const field of ['primaryColor', 'primaryColorHover', 'backgroundColor', 'secondaryBackgroundColor',
    'surfaceColor', 'textColor', 'textSecondaryColor', 'borderColor', 'sidebarColor', 'topbarColor',
    'accentSoft', 'successColor', 'warningColor', 'dangerColor']) {
    if (values[field] !== undefined && !/^#[0-9a-f]{3}(?:[0-9a-f]{3})?$/i.test(String(values[field]))) {
      throw invalid(`${field} must be a valid hex color.`);
    }
  }
  if (values.smtpPort !== undefined && (!Number.isInteger(Number(values.smtpPort)) || Number(values.smtpPort) < 1 || Number(values.smtpPort) > 65535)) {
    throw invalid('SMTP port must be between 1 and 65535.');
  }
  if (values.smtpSecure !== undefined && ![true, false, 'true', 'false'].includes(values.smtpSecure)) {
    throw invalid('SMTP secure setting must be boolean.');
  }
  if (values.smsProvider !== undefined && !['fast2sms', 'msg91', 'none'].includes(values.smsProvider)) {
    throw invalid('SMS provider is unsupported.');
  }
  if (values.gstScrapeMode !== undefined && values.gstScrapeMode !== 'playwright') {
    throw invalid('GST fetch mode is unsupported.');
  }
  if (values.jwtExpiry !== undefined && !['15m', '30m', '1h'].includes(values.jwtExpiry)) {
    throw invalid('JWT expiry is unsupported.');
  }
  if (values.trialDays !== undefined && ![7, 14, 30, '7', '14', '30'].includes(values.trialDays)) {
    throw invalid('Trial days must be 7, 14 or 30.');
  }
  if (values.maxLoginAttempts !== undefined && ![3, 5, 10, '3', '5', '10'].includes(values.maxLoginAttempts)) {
    throw invalid('Maximum login attempts must be 3, 5 or 10.');
  }
  if (values.rateLimit !== undefined && (!Number.isInteger(Number(values.rateLimit)) || Number(values.rateLimit) < 10 || Number(values.rateLimit) > 10000)) {
    throw invalid('Rate limit must be between 10 and 10000 requests.');
  }
  if (values.gstCacheDays !== undefined && (!Number.isInteger(Number(values.gstCacheDays)) || Number(values.gstCacheDays) < 1 || Number(values.gstCacheDays) > 365)) {
    throw invalid('GST cache days must be between 1 and 365.');
  }
  if (values.features !== undefined && !Array.isArray(values.features)) throw invalid('Marketing features must be an array.');
  if (values.testimonials !== undefined && !Array.isArray(values.testimonials)) throw invalid('Marketing testimonials must be an array.');

  return { section, changedFields: entries.map(([key]) => key) };
}

module.exports = { validatePlatformSettingsUpdate, SECTION_KEYS };
