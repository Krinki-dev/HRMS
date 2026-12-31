'use strict';

const ACTIONS = new Set([
  'tenant.updated',
  'tenant.suspended',
  'tenant.activated',
  'tenant.soft_deleted',
  'tenant.modules.updated',
  'tenant.pricing.updated',
  'platform.settings.updated',
  'plan.created',
  'plan.updated',
  'plan.deactivated',
  'plan.pricing.updated',
  'plan.discounts.updated',
  'plan.promo.saved',
  'plan.promo.deleted',
  'company_document.reviewed',
  'provisioning.retry',
  'tenant.operational_company.mapped',
  'tenant.notifications.updated',
  'tenant.notifications.smtp_test_sent',
  'backup.retention_hold.placed',
  'backup.retention_hold.released',
  'platform.smtp_test_sent',
]);

async function recordPlatformAdminAudit(tx, req, event) {
  if (!tx || typeof tx.$executeRaw !== 'function') {
    throw new TypeError('A Central transaction client is required for platform audit logging');
  }
  const actorUserId = req?.user?.id;
  const actorEmail = String(req?.user?.email || '').trim().toLowerCase();
  if (!actorUserId || !actorEmail) {
    throw new Error('Authenticated Central platform administrator identity is required for audit logging');
  }
  if (!event || !ACTIONS.has(event.action)) {
    throw new TypeError('Unsupported platform audit action');
  }

  const metadata = event.metadata && typeof event.metadata === 'object' && !Array.isArray(event.metadata)
    ? event.metadata
    : {};
  const userAgent = String(req.get?.('user-agent') || req.headers?.['user-agent'] || '').slice(0, 500) || null;
  const ipAddress = String(req.ip || '').slice(0, 64) || null;

  await tx.$executeRaw`
    INSERT INTO public.platform_admin_audit_logs
      (actor_user_id, actor_email, action, target_type, target_id, reason, metadata, ip_address, user_agent)
    VALUES
      (${actorUserId}::uuid, ${actorEmail}, ${event.action}, ${event.targetType},
       ${event.targetId || null}::uuid, ${event.reason || null}, ${JSON.stringify(metadata)}::jsonb,
       ${ipAddress}, ${userAgent})
  `;
}

module.exports = { recordPlatformAdminAudit };
