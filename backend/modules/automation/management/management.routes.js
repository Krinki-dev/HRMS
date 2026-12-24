const express = require('express');
const router  = express.Router();

const auth    = require('../../../shared/middleware/auth');
const requireCompanyContext = require('../../../shared/middleware/requireCompanyContext');
const { sendSuccess, sendError, ERROR_CODES } = require('../../../shared/utils/response');
const { updateCompanyTask } = require('../taskOwnership');

router.use(auth);
router.use(requireCompanyContext);

const { isTrustedSystemRole } = require('../../../shared/utils/isTrustedSystemRole');
const HR_SYSTEM_ROLES = new Set(['super_admin', 'admin', 'hr_admin', 'hr_manager', 'hr']);
const UIDAI_PORTAL_AUTOMATION_RELEASED = false;
function requireHr(req, res, next) {
  if (!isTrustedSystemRole(req.operationalUser, HR_SYSTEM_ROLES)) {
    return sendError(res, ERROR_CODES.FORBIDDEN, 'HR role required.', 403);
  }
  return next();
}
function requireUidaiPortalRelease(req, res, next) {
  if (!UIDAI_PORTAL_AUTOMATION_RELEASED) {
    const message = req.path.endsWith('/captcha')
      ? 'UIDAI portal automation is not released; do not submit CAPTCHA through HRMS.'
      : req.path.endsWith('/otp')
        ? 'UIDAI portal automation is not released; do not submit OTP through HRMS.'
        : 'Aadhaar portal automation is not released. Use the candidate-led identity process.';
    return sendError(res, ERROR_CODES.SERVER, message, 503);
  }
  return next();
}

router.use(requireHr);

const safeJson = s => { try { return JSON.parse(s); } catch { return s; } };

function fmtTask(t, full = false) {
  return {
    id:           t.id,
    taskType:     t.task_type,
    status:       t.status,
    reviewData:   t.status === 'review_required' && t.result_data ? safeJson(t.result_data) : undefined,
    startedAt:    t.started_at,
    completedAt:  t.completed_at,
    errorMessage: t.error_message,
    captchaImage: full ? (t.captcha_image || null) : undefined,
    resultData:   t.result_data ? safeJson(t.result_data) : null,
    retryCount:   t.retry_count,
    logs: (t.logs || []).map(l => ({
      step:        l.step_number,
      description: l.step_description,
      status:      l.status,
      error:       l.error,
      timestamp:   l.timestamp,
    })),
  };
}

router.get('/tasks', async (req, res) => {
  try {
    const { status } = req.query;
    const where = { company_id: req.user.companyId, task_type: { not: 'aadhaar_kyc' } };
    if (status) where.status = status;

    const tasks = await req.db.automation_tasks.findMany({
      where,
      orderBy: { created_at: 'desc' },
      take:    100,
      include: { logs: { orderBy: { step_number: 'asc' } } },
    });

    return sendSuccess(res, tasks.map(t => fmtTask(t, false)));
  } catch (e) {
    console.error('[Management/tasks]', e.message);
    return sendError(res, ERROR_CODES.SERVER, e.message, 500);
  }
});

router.get('/task/:taskId', requireUidaiPortalRelease, async (req, res) => {
  try {
    const task = await req.db.automation_tasks.findFirst({
      where:   { id: req.params.taskId, company_id: req.user.companyId },
      include: { logs: { orderBy: { step_number: 'asc' } } },
    });
    if (!task) return sendError(res, ERROR_CODES.NOT_FOUND, 'Task not found', 404);
    return sendSuccess(res, fmtTask(task, true));
  } catch (e) {
    console.error('[Management/task]', e.message);
    return sendError(res, ERROR_CODES.SERVER, e.message, 500);
  }
});

router.post('/task/:taskId/captcha', requireUidaiPortalRelease, async (req, res) => {
  try {
    const { captcha } = req.body;
    if (!captcha?.trim())
      return sendError(res, ERROR_CODES.VALIDATION, 'captcha required', 400);

    const task = await req.db.automation_tasks.findFirst({
      where: { id: req.params.taskId, company_id: req.user.companyId, task_type: { not: 'aadhaar_kyc' } },
    });
    if (!task) return sendError(res, ERROR_CODES.NOT_FOUND, 'Task not found', 404);
    if (task.status !== 'captcha_required')
      return sendError(res, ERROR_CODES.VALIDATION,
        `Status is "${task.status}", expected "captcha_required"`, 400);

    await updateCompanyTask(req.db, req.user.companyId, req.params.taskId, {
      input_data: JSON.stringify({ captcha: captcha.trim() }),
    });
    return sendSuccess(res, null, 'Captcha submitted');
  } catch (e) {
    console.error('[Management/captcha]', e.message);
    return sendError(res, ERROR_CODES.SERVER, e.message, 500);
  }
});

router.post('/task/:taskId/otp', requireUidaiPortalRelease, async (req, res) => {
  try {
    const { otp } = req.body;
    if (!otp?.trim() || !/^\d{6}$/.test(otp.trim()))
      return sendError(res, ERROR_CODES.VALIDATION, 'OTP must be 6 digits', 400);

    const task = await req.db.automation_tasks.findFirst({
      where: { id: req.params.taskId, company_id: req.user.companyId },
    });
    if (!task) return sendError(res, ERROR_CODES.NOT_FOUND, 'Task not found', 404);
    if (task.status !== 'otp_required')
      return sendError(res, ERROR_CODES.VALIDATION,
        `Status is "${task.status}", expected "otp_required"`, 400);

    await updateCompanyTask(req.db, req.user.companyId, req.params.taskId, {
      input_data: JSON.stringify({ otp: otp.trim() }),
    });
    return sendSuccess(res, null, 'OTP submitted');
  } catch (e) {
    console.error('[Management/otp]', e.message);
    return sendError(res, ERROR_CODES.SERVER, e.message, 500);
  }
});

router.post('/task/:taskId/confirm', requireUidaiPortalRelease, async (req, res) => {
  try {
    const { confirm, mobile, email } = req.body;
    if (confirm !== 'YES')
      return sendError(res, ERROR_CODES.VALIDATION, 'confirm must be "YES"', 400);
    if (!mobile || !email)
      return sendError(res, ERROR_CODES.VALIDATION, 'Mobile and email required', 400);

    const task = await req.db.automation_tasks.findFirst({
      where: { id: req.params.taskId, company_id: req.user.companyId },
    });
    if (!task) return sendError(res, ERROR_CODES.NOT_FOUND, 'Task not found', 404);
    if (task.status !== 'review_required')
      return sendError(res, ERROR_CODES.VALIDATION,
        `Status is "${task.status}", expected "review_required"`, 400);

    const { encrypt } = require('../../../shared/utils/encryption');

    await updateCompanyTask(req.db, req.user.companyId, req.params.taskId, {
      input_data: JSON.stringify({
        confirm: 'YES',
        mobile: encrypt(mobile),
        email: encrypt(email),
      }),
      status: 'running',
    });
    return sendSuccess(res, null, 'Confirmed — saving to central database');
  } catch (e) {
    console.error('[Management/confirm]', e.message);
    return sendError(res, ERROR_CODES.SERVER, e.message, 500);
  }
});

router.post('/task/:taskId/cancel', async (req, res) => {
  try {
    const cancelled = await req.db.automation_tasks.updateMany({
      where: {
        id: req.params.taskId,
        company_id: req.user.companyId,
        status: { in: ['queued', 'running', 'captcha_required', 'otp_required', 'review_required'] },
      },
      data: { status: 'cancelled', completed_at: new Date() },
    });
    if (cancelled.count !== 1) {
      return sendError(res, ERROR_CODES.CONFLICT, 'Task is not active or was already completed.', 409);
    }
    return sendSuccess(res, null, 'Task cancelled');
  } catch (e) {
    console.error('[Management/cancel]', e.message);
    return sendError(res, ERROR_CODES.SERVER, 'Task cancellation failed.', 500);
  }
});

router.post('/task/:taskId/refresh-captcha', requireUidaiPortalRelease, async (req, res) => {
  try {
    const task = await req.db.automation_tasks.findFirst({
      where: { id: req.params.taskId, company_id: req.user.companyId },
    });
    if (!task) return sendError(res, ERROR_CODES.NOT_FOUND, 'Task not found', 404);
    if (task.status !== 'captcha_required')
      return sendError(res, ERROR_CODES.VALIDATION,
        `Status is "${task.status}", expected "captcha_required"`, 400);

    await updateCompanyTask(req.db, req.user.companyId, req.params.taskId, {
      input_data: JSON.stringify({ refreshCaptcha: true }),
    });
    return sendSuccess(res, null, 'Refresh requested — new captcha image will appear shortly');
  } catch (e) {
    console.error('[Management/refresh-captcha]', e.message);
    return sendError(res, ERROR_CODES.SERVER, e.message, 500);
  }
});

module.exports = router;

