'use strict';

const express = require('express');
const multer = require('multer');
const rateLimit = require('express-rate-limit');
const controller = require('./candidate-onboarding.public.controller');
const { sendError, ERROR_CODES } = require('../../shared/utils/response');

const router = express.Router();
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024, files: 1, fields: 2, parts: 3 },
  fileFilter: (_req, file, callback) => {
    const allowed = ['application/zip', 'application/x-zip-compressed', 'application/octet-stream'];
    callback(allowed.includes(file.mimetype) ? null : new Error('Only ZIP archives are accepted.'), allowed.includes(file.mimetype));
  },
});
const uploadLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
});

function parseZip(req, res, next) {
  upload.single('file')(req, res, error => {
    if (error) return sendError(res, ERROR_CODES.VALIDATION, error.message || 'Invalid ZIP upload.', 400);
    return next();
  });
}

function requireRecruitmentEntitlement(req, res, next) {
  const modules = req.tenant?.enabledModules;
  if (!Array.isArray(modules) || !modules.includes('recruitment')) {
    return sendError(res, ERROR_CODES.FORBIDDEN, 'Recruitment is not enabled for this company.', 403);
  }
  return next();
}

// Bearer token is sent in Authorization, never in URL/query strings.
router.use((req, res, next) => {
  res.set('Cache-Control', 'no-store');
  res.set('Referrer-Policy', 'no-referrer');
  res.set('X-Content-Type-Options', 'nosniff');
  next();
});
router.use(requireRecruitmentEntitlement);

router.get('/session', uploadLimiter, controller.getSession);
router.post('/method', uploadLimiter, controller.selectMethod);
router.post('/consent', uploadLimiter, controller.recordConsent);
router.post('/consent/withdraw', uploadLimiter, controller.withdrawConsent);
router.post('/upload-zip', uploadLimiter, parseZip, controller.uploadZip);

module.exports = router;
