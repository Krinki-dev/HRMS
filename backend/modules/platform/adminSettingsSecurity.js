'use strict';

const SECRET_KEY_PATTERN = /(?:pass(?:word)?|secret|token|api[_-]?key|private[_-]?key|credential|connection[_-]?string|db[_-]?url)/i;
const MASK = '********';

/**
 * Clone settings while masking any secret-bearing property, including values
 * in unrecognized sections and nested integration configuration.
 */
function maskSensitiveSettings(value, depth = 0) {
  if (depth > 8) return '[REDACTED_DEPTH_LIMIT]';
  if (value === null || typeof value !== 'object') return value;
  if (Array.isArray(value)) return value.map((item) => maskSensitiveSettings(item, depth + 1));

  const masked = {};
  for (const [key, entry] of Object.entries(value)) {
    if (SECRET_KEY_PATTERN.test(key) && !/^has[A-Z]/.test(key)) {
      masked[key] = entry === null || entry === '' ? entry : MASK;
    } else {
      masked[key] = maskSensitiveSettings(entry, depth + 1);
    }
  }
  return masked;
}

module.exports = { maskSensitiveSettings, SECRET_KEY_PATTERN, MASK };
