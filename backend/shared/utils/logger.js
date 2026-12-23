const { createLogger, format, transports } = require('winston');
const path = require('path');

const { combine, timestamp, printf, colorize, errors, json } = format;

const SENSITIVE_TOKENS = new Set([
  'aadhaar', 'aadhar', 'pan', 'uan', 'esi', 'gstin', 'account', 'ifsc',
  'otp', 'password', 'token', 'authorization', 'cookie', 'dob',
  'dateofbirth', 'email', 'phone', 'mobile', 'contact', 'name', 'address',
]);

function isSensitiveKey(key) {
  const normalized = String(key).replace(/([a-z0-9])([A-Z])/g, '$1_$2').toLowerCase();
  return normalized.split(/[^a-z0-9]+/).some((part) => SENSITIVE_TOKENS.has(part));
}

function maskEmail(value) {
  const [local, domain] = String(value).split('@');
  if (!domain) return '[REDACTED]';
  return `${String(local).slice(0, 1)}***@${domain}`;
}

function maskPhone(value) {
  const digits = String(value).replace(/\D/g, '');
  return digits.length >= 4 ? '******' + digits.slice(-4) : '[REDACTED]';
}

function redactText(value) {
  return String(value)
    .replace(/\b[A-Z]{5}\d{4}[A-Z]\b/gi, '[REDACTED_PAN]')
    .replace(/\b\d{12}\b/g, '[REDACTED_12_DIGIT_ID]')
    .replace(/([\w.+-])[\w.+-]*@([\w.-]+\.[A-Za-z]{2,})/g, '$1***@$2')
    .replace(/(^|[^\d])((?:\+?91[\s-]?)?[6-9]\d(?:[\s-]?\d){8})(?!\d)/g, '$1[REDACTED_PHONE]');
}

function redactValue(value, key = '', depth = 0) {
  if (isSensitiveKey(key)) {
    if (/email/i.test(key)) return maskEmail(value);
    if (/(phone|mobile)/i.test(key)) return maskPhone(value);
    return '[REDACTED]';
  }
  if (typeof value === 'string') return redactText(value);
  if (Array.isArray(value)) {
    if (depth >= 8) return '[REDACTED_MAX_DEPTH]';
    return value.map((item) => redactValue(item, key, depth + 1));
  }
  if (value && typeof value === 'object') {
    // Do not pass an over-deep object through unchanged: it may contain PII or
    // credentials below the traversal limit. Fail closed at the logger boundary.
    if (depth >= 8) return '[REDACTED_MAX_DEPTH]';
    return Object.fromEntries(Object.entries(value).map(([childKey, childValue]) => [
      childKey,
      redactValue(childValue, childKey, depth + 1),
    ]));
  }
  return value;
}

const redactSensitive = format((info) => {
  for (const [key, value] of Object.entries(info)) {
    if (key !== 'level' && key !== 'timestamp') info[key] = redactValue(value, key);
  }
  return info;
})();

const consoleFormat = printf(({ level, message, timestamp, stack, ...meta }) => {
  const metaStr = Object.keys(meta).length ? ' ' + JSON.stringify(meta) : '';
  return `${timestamp} [${level}]: ${stack || message}${metaStr}`;
});

const fileFormat = combine(
  redactSensitive,
  timestamp(),
  errors({ stack: true }),
  json()
);

const LOG_DIR = path.join(process.cwd(), 'logs');

const logger = createLogger({
  level: process.env.LOG_LEVEL || (process.env.DEBUG_MODE === 'true' ? 'debug' : 'info'),
  defaultMeta: { service: 'hrms-backend' },
  transports: [
    
    new transports.Console({
      format: combine(
        redactSensitive,
        colorize({ all: true }),
        timestamp({ format: 'YYYY-MM-DD HH:mm:ss' }),
        errors({ stack: true }),
        consoleFormat
      ),
    }),
    
    new transports.File({
      filename: path.join(LOG_DIR, 'error.log'),
      level: 'error',
      format: fileFormat,
      maxsize: 10 * 1024 * 1024, 
      maxFiles: 5,
    }),
    
    new transports.File({
      filename: path.join(LOG_DIR, 'combined.log'),
      format: fileFormat,
      maxsize: 20 * 1024 * 1024, 
      maxFiles: 10,
    }),
  ],
  
  exitOnError: false,
});

logger.stream = {
  write: (message) => {
    logger.http(message.trim());
  },
};

if (process.env.NODE_ENV === 'test') {
  logger.silent = true;
}

module.exports = logger;
