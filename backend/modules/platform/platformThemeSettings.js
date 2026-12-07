'use strict';

const THEME_FIELDS = [
  'primaryColor', 'primaryColorHover', 'backgroundColor', 'secondaryBackgroundColor',
  'surfaceColor', 'textColor', 'textSecondaryColor', 'borderColor', 'accentSoft',
  'sidebarColor', 'topbarColor', 'successColor', 'warningColor', 'dangerColor',
];

function extractPublicThemeSettings(values) {
  if (!values || typeof values !== 'object' || Array.isArray(values)) return {};
  const result = {};
  for (const field of THEME_FIELDS) {
    const value = values[field];
    if (typeof value === 'string' && /^#[0-9a-f]{3}(?:[0-9a-f]{3})?$/i.test(value)) {
      result[field] = value;
    }
  }
  return result;
}

module.exports = { THEME_FIELDS, extractPublicThemeSettings };
