'use strict';
/**
 * @file plans.routes.js
 * Mount ONCE in server.js at: app.use('/api/v1/platform', require('./modules/platform/plans.routes'));
 *
 * PUBLIC (no auth):
 *   GET  /api/v1/platform/plans                  → list active plans for onboarding
 *   POST /api/v1/platform/plans/calculate         → real-time price calculator
 *   POST /api/v1/platform/plans/validate-promo    → promo code check
 *
 * ADMIN (requires is_platform_admin):
 *   GET    /api/v1/platform/admin/plans            → all plans (incl. inactive)
 *   POST   /api/v1/platform/admin/plans            → create plan
 *   PUT    /api/v1/platform/admin/plans/:id        → update plan
 *   DELETE /api/v1/platform/admin/plans/:id        → delete plan
 *   GET    /api/v1/platform/admin/plans/pricing    → get module pricing
 *   PUT    /api/v1/platform/admin/plans/pricing    → save module pricing
 *   GET    /api/v1/platform/admin/plans/discounts  → get discount config
 *   PUT    /api/v1/platform/admin/plans/discounts  → save discount config
 *   GET    /api/v1/platform/admin/plans/promos     → list promo codes
 *   POST   /api/v1/platform/admin/plans/promos     → create/update promo code
 *   DELETE /api/v1/platform/admin/plans/promos/:code → delete promo
 */
const express = require('express');
const router  = express.Router();
const auth    = require('../../shared/middleware/auth');
const requirePlatformAdmin = require('../../shared/middleware/platformAdmin');
const { sendSuccess, sendError, ERROR_CODES } = require('../../shared/utils/response');
const logger  = require('../../shared/utils/logger');
const { centralPrisma } = require('../../shared/utils/centralPrisma');
const { withPlatformAdminRLS } = require('../../shared/utils/rlsContext');
const { recordPlatformAdminAudit } = require('./platformAdminAudit');
const svc     = require('./plans.service');


function sendPlanMutationError(res, err, fallback) {
  const message = String(err?.message || '');
  if (message === 'Plan not found') return sendError(res, ERROR_CODES.NOT_FOUND, message, 404);
  const validation = /^(Plan name|Plan slug|Base price|Employee cap|Employee overage price|Trial days|Sort order|included_modules|addon_modules|A module cannot|The free baseline)/.test(message);
  return sendError(res, validation ? ERROR_CODES.VALIDATION : ERROR_CODES.SERVER,
    validation ? message : fallback, validation ? 400 : 500);
}

// ══════════════════════════════════════════════════════════════════════════════
// PUBLIC — no auth, used during tenant onboarding
// ══════════════════════════════════════════════════════════════════════════════

router.get('/my-plan', auth, async (req, res) => {
  try {
    const planId = req.user?.plan || 'free';
    const planName = planId === 'trial' ? '14-Day Trial' : (planId === 'pro' ? 'Pro' : (planId === 'custom' ? 'Custom / Add-on' : 'Basic / Free'));
    const expiresAt = req.user?.planExpiresAt || null;
    return sendSuccess(res, {
      plan: {
        id: planId,
        name: planName,
        expiresAt,
        daysLeft: expiresAt ? Math.max(0, Math.ceil((new Date(expiresAt) - new Date()) / (1000 * 60 * 60 * 24))) : null,
        expired: expiresAt ? new Date(expiresAt) < new Date() : false,
        modules: req.user?.modules || [],
        maxEmployees: req.user?.maxEmployees || 200,
        joinedAt: req.user?.createdAt || null,
      },
    }, 'Current plan fetched');
  } catch (err) {
    logger.error('[plans/my-plan]', err);
    return sendError(res, ERROR_CODES.SERVER, 'Failed to load current plan', 500);
  }
});

router.get('/plans', async (req, res) => {
  try {
    const [plans, modulePricing, discounts] = await Promise.all([
      svc.getPlans(),
      svc.getModulePricing(),
      svc.getDiscounts(),
    ]);
    return sendSuccess(res, { plans, modulePricing, discounts });
  } catch (err) {
    logger.error('[plans/list]', err);
    return sendError(res, ERROR_CODES.SERVER, 'Failed to load plans', 500);
  }
});

router.post('/plans/calculate', async (req, res) => {
  try {
    const { planSlug, selectedAddons, billingMonths, employeeCount, promoCode, retentionYears = 8 } = req.body;
    if (!planSlug) return sendError(res, ERROR_CODES.VALIDATION, 'planSlug required', 400);
    const result = await svc.calculatePrice({ planSlug, selectedAddons, billingMonths, employeeCount, promoCode, retentionYears });
    return sendSuccess(res, result);
  } catch (err) {
    const message = String(err?.message || 'Calculation failed');
    const validation = /^(A valid plan|Billing period|Employee count|Selected add-ons|Duplicate add-ons|Selected plan|Module |Pricing is not configured|Discount configuration|Promo code|Calculated )/.test(message);
    return sendError(res, validation ? ERROR_CODES.VALIDATION : ERROR_CODES.SERVER,
      validation ? message : 'Calculation failed', validation ? 400 : 500);
  }
});

router.post('/plans/validate-promo', async (req, res) => {
  try {
    const { code } = req.body;
    if (!code) return sendError(res, ERROR_CODES.VALIDATION, 'code required', 400);
    const promo = await svc.validatePromoCode(code);
    if (!promo) return sendError(res, ERROR_CODES.NOT_FOUND, 'Invalid or expired promo code', 404);
    return sendSuccess(res, { promo }, 'Promo code applied!');
  } catch (err) {
    return sendError(res, ERROR_CODES.SERVER, 'Validation failed', 500);
  }
});

// ══════════════════════════════════════════════════════════════════════════════
// ADMIN — platform owner only
// NOTE: /admin/* paths are served at /api/v1/platform/admin/* because this
//       router is mounted at /api/v1/platform — NOT inside admin.routes.js
// ══════════════════════════════════════════════════════════════════════════════

router.get('/admin/plans', auth, requirePlatformAdmin, async (req, res) => {
  try {
    const [plans, modulePricing, discounts, promoCodes] = await Promise.all([
      svc.getPlans({ includeInactive: true }),
      svc.getModulePricing(),
      svc.getDiscounts(),
      svc.getPromoCodes(),
    ]);
    return sendSuccess(res, { plans, modulePricing, discounts, promoCodes });
  } catch (err) {
    return sendError(res, ERROR_CODES.SERVER, 'Failed to load plan catalog', 500);
  }
});

router.post('/admin/plans', auth, requirePlatformAdmin, async (req, res) => {
  try {
    const plan = await withPlatformAdminRLS(centralPrisma, async (tx) => {
      const saved = await svc.savePlan({ ...req.body }, tx);
      await recordPlatformAdminAudit(tx, req, {
        action: 'plan.created',
        targetType: 'plan',
        targetId: saved.id,
        metadata: { changedFields: Object.keys(req.body || {}).filter((key) => /^[a-zA-Z][a-zA-Z0-9_]{0,79}$/.test(key)) },
      });
      return saved;
    });
    logger.info(`[Admin] Plan created: ${plan.name} by ${req.user?.email}`);
    return sendSuccess(res, plan, 'Plan created');
  } catch (err) {
    logger.error('[Admin/plans/create]', err);
    return sendPlanMutationError(res, err, 'Create failed');
  }
});

router.put('/admin/plans/pricing', auth, requirePlatformAdmin, async (req, res) => {
  try {
    const pricing = await withPlatformAdminRLS(centralPrisma, async (tx) => {
      const saved = await svc.saveModulePricing(req.body, tx);
      await recordPlatformAdminAudit(tx, req, {
        action: 'plan.pricing.updated',
        targetType: 'module_pricing',
        metadata: { modules: Object.keys(req.body || {}).slice(0, 50) },
      });
      return saved;
    });
    logger.info(`[Admin] Module pricing updated by ${req.user?.email}`);
    return sendSuccess(res, pricing, 'Module pricing saved');
  } catch (err) {
    if (err.code === 'ERR_PLATFORM_PLAN_CONFIG') return sendError(res, ERROR_CODES.VALIDATION, err.message, 400);
    logger.error('[Admin/plans/pricing]', err);
    return sendError(res, ERROR_CODES.SERVER, 'Save failed', 500);
  }
});

router.get('/admin/plans/pricing', auth, requirePlatformAdmin, async (req, res) => {
  try { return sendSuccess(res, await svc.getModulePricing()); }
  catch (err) { return sendError(res, ERROR_CODES.SERVER, 'Failed', 500); }
});

router.put('/admin/plans/discounts', auth, requirePlatformAdmin, async (req, res) => {
  try {
    const d = await withPlatformAdminRLS(centralPrisma, async (tx) => {
      const saved = await svc.saveDiscounts(req.body, tx);
      await recordPlatformAdminAudit(tx, req, {
        action: 'plan.discounts.updated',
        targetType: 'discount_config',
        metadata: { changedFields: Object.keys(req.body || {}).filter((key) => /^[a-zA-Z][a-zA-Z0-9_]{0,79}$/.test(key)) },
      });
      return saved;
    });
    return sendSuccess(res, d, 'Discounts saved');
  } catch (err) {
    if (err.code === 'ERR_PLATFORM_PLAN_CONFIG') return sendError(res, ERROR_CODES.VALIDATION, err.message, 400);
    logger.error('[Admin/plans/discounts]', err);
    return sendError(res, ERROR_CODES.SERVER, 'Save failed', 500);
  }
});

router.get('/admin/plans/discounts', auth, requirePlatformAdmin, async (req, res) => {
  try { return sendSuccess(res, await svc.getDiscounts()); }
  catch (err) { return sendError(res, ERROR_CODES.SERVER, 'Failed', 500); }
});

router.get('/admin/plans/promos', auth, requirePlatformAdmin, async (req, res) => {
  try { return sendSuccess(res, await svc.getPromoCodes()); }
  catch (err) { return sendError(res, ERROR_CODES.SERVER, 'Failed', 500); }
});

router.post('/admin/plans/promos', auth, requirePlatformAdmin, async (req, res) => {
  try {
    const { code, type, value_paise, value_pct, expiry, is_active = true, description } = req.body || {};
    const normalizedCode = String(code || '').trim().toUpperCase();
    if (!/^[A-Z0-9][A-Z0-9_-]{1,31}$/.test(normalizedCode)) {
      return sendError(res, ERROR_CODES.VALIDATION, 'Promo code must be 2–32 letters, numbers, hyphens or underscores.', 400);
    }
    if (!['flat', 'percent'].includes(type)) {
      return sendError(res, ERROR_CODES.VALIDATION, 'Promo type must be flat or percent.', 400);
    }
    const flatValue = type === 'flat' ? Number(value_paise) : null;
    const percentValue = type === 'percent' ? Number(value_pct) : null;
    if (type === 'flat' && (!Number.isSafeInteger(flatValue) || flatValue <= 0)) {
      return sendError(res, ERROR_CODES.VALIDATION, 'Flat promo value must be a positive amount in paise.', 400);
    }
    if (type === 'percent' && (!Number.isFinite(percentValue) || percentValue <= 0 || percentValue > 100)) {
      return sendError(res, ERROR_CODES.VALIDATION, 'Percentage promo must be greater than 0 and no more than 100.', 400);
    }
    if (expiry && !Number.isFinite(Date.parse(expiry))) {
      return sendError(res, ERROR_CODES.VALIDATION, 'Promo expiry must be a valid date.', 400);
    }
    if (typeof is_active !== 'boolean' || (description != null && String(description).length > 240)) {
      return sendError(res, ERROR_CODES.VALIDATION, 'Invalid promo status or description.', 400);
    }
    const promo = await withPlatformAdminRLS(centralPrisma, async (tx) => {
      const saved = await svc.savePromoCode({
        code: normalizedCode, type, value_paise: flatValue, value_pct: percentValue,
        expiry: expiry || null, is_active, description: String(description || '').trim(),
      }, tx);
      await recordPlatformAdminAudit(tx, req, {
        action: 'plan.promo.saved',
        targetType: 'promo_code',
        metadata: { code: normalizedCode, type, isActive: is_active },
      });
      return saved;
    });
    return sendSuccess(res, promo, 'Promo code saved');
  } catch (err) {
    logger.error('[Admin/plans/promos]', err);
    return sendError(res, ERROR_CODES.SERVER, 'Save failed', 500);
  }
});

router.delete('/admin/plans/promos/:code', auth, requirePlatformAdmin, async (req, res) => {
  try {
    const code = String(req.params.code || '').trim().toUpperCase();
    await withPlatformAdminRLS(centralPrisma, async (tx) => {
      await svc.deletePromoCode(code, tx);
      await recordPlatformAdminAudit(tx, req, {
        action: 'plan.promo.deleted',
        targetType: 'promo_code',
        metadata: { code },
      });
    });
    return sendSuccess(res, null, 'Deleted');
  } catch (err) {
    return sendError(res, ERROR_CODES.SERVER, 'Failed', 500);
  }
});

// ─── PUT and DELETE for plans come AFTER /pricing and /discounts to avoid
//     Express matching ":id" as "pricing" or "discounts"
router.put('/admin/plans/:id', auth, requirePlatformAdmin, async (req, res) => {
  try {
    const plan = await withPlatformAdminRLS(centralPrisma, async (tx) => {
      const saved = await svc.savePlan({ ...req.body, id: req.params.id }, tx);
      await recordPlatformAdminAudit(tx, req, {
        action: 'plan.updated',
        targetType: 'plan',
        targetId: saved.id,
        metadata: { changedFields: Object.keys(req.body || {}).filter((key) => /^[a-zA-Z][a-zA-Z0-9_]{0,79}$/.test(key)) },
      });
      return saved;
    });
    return sendSuccess(res, plan, 'Plan updated');
  } catch (err) {
    logger.error('[Admin/plans/update]', err);
    return sendPlanMutationError(res, err, 'Update failed');
  }
});

router.delete('/admin/plans/:id', auth, requirePlatformAdmin, async (req, res) => {
  try {
    await withPlatformAdminRLS(centralPrisma, async (tx) => {
      await svc.deletePlan(req.params.id, tx);
      await recordPlatformAdminAudit(tx, req, {
        action: 'plan.deactivated',
        targetType: 'plan',
        targetId: req.params.id,
        metadata: { changedFields: ['is_active'] },
      });
    });
    return sendSuccess(res, null, 'Plan deactivated');
  } catch (err) {
    logger.error('[Admin/plans/deactivate]', err);
    return sendPlanMutationError(res, err, 'Could not deactivate plan');
  }
});

module.exports = router;
