const svc  = require('./roles.service');
const { sendSuccess, sendError, ERROR_CODES } = require('../../shared/utils/response');
const { resolveCompanyId } = require('../../shared/utils/tenantResolver');
const eventNotifier = require('../notifications/event-notifier.service');

const wrap = (fn) => async (req, res) => {
  try { await fn(req, res); }
  catch (e) {
    if (e.message === 'NOT_FOUND')       return sendError(res, ERROR_CODES.NOT_FOUND,   'Role not found.', 404);
    if (e.message === 'NAME_REQUIRED')   return sendError(res, ERROR_CODES.VALIDATION,  'Role name is required.');
    if (e.message === 'DUPLICATE_NAME')  return sendError(res, ERROR_CODES.VALIDATION,  'A role with this name already exists.');
    if (e.message === 'SYSTEM_ROLE')     return sendError(res, ERROR_CODES.VALIDATION,  'System roles cannot be modified or deleted.');
    if (e.message === 'ROLE_IN_USE')     return sendError(res, ERROR_CODES.VALIDATION,  'Cannot delete — users are assigned to this role.');
    if (e.message === 'ROLE_NOT_FOUND')  return sendError(res, ERROR_CODES.NOT_FOUND,   'Role not found.', 404);
    if (e.message === 'USER_NOT_FOUND')  return sendError(res, ERROR_CODES.NOT_FOUND,   'User not found.', 404);
    if (e.message === 'ROLE_PERMISSION_ESCALATION') return sendError(res, ERROR_CODES.FORBIDDEN, 'A role cannot grant permissions the acting administrator does not hold.', 403);
    if (e.message === 'INVALID_ROLE_PERMISSIONS') return sendError(res, ERROR_CODES.VALIDATION, 'Role permissions must be a valid permission object.');
    if (e.message === 'SELF_ROLE_ASSIGNMENT_FORBIDDEN') return sendError(res, ERROR_CODES.FORBIDDEN, 'Administrators cannot change their own role.', 403);
    if (e.message === 'SYSTEM_ROLE_ASSIGNMENT_FORBIDDEN') return sendError(res, ERROR_CODES.FORBIDDEN, 'Only a Super Admin can assign the Super Admin system role.', 403);
    console.error('[Roles]', e.message);
    sendError(res, ERROR_CODES.SERVER, 'Server error.', 500);
  }
};

module.exports = {
  list: wrap(async (req, res) => {
    const tenantId = await resolveCompanyId(req);
    sendSuccess(res, {
      roles:     await svc.list(req.db, tenantId),
      templates: svc.getTemplates(),
    });
  }),

  create: wrap(async (req, res) => {
    const tenantId = await resolveCompanyId(req);
    const created = await svc.create(req.db, tenantId, req.body, req.user?._parsedPermissions || req.user?.permissions);
    eventNotifier.notifyRoleChanged({
      db: req.db,
      tenantId: req.user.centralTenantId,
      companyId: tenantId,
      roleName: created.name,
      actorLabel: req.user?.email,
      action: 'created',
    }).catch(() => {});
    sendSuccess(res, created, 'Role created.', 201);
  }),

  update: wrap(async (req, res) => {
    const tenantId = await resolveCompanyId(req);
    const updated = await svc.update(req.db, tenantId, req.params.id, req.body, req.user?._parsedPermissions || req.user?.permissions);
    eventNotifier.notifyRoleChanged({
      db: req.db,
      tenantId: req.user.centralTenantId,
      companyId: tenantId,
      roleName: updated.name,
      actorLabel: req.user?.email,
      action: 'updated',
    }).catch(() => {});
    sendSuccess(res, updated, 'Role updated.');
  }),

  remove: wrap(async (req, res) => {
    const tenantId = await resolveCompanyId(req);
    await svc.remove(req.db, tenantId, req.params.id);
    sendSuccess(res, null, 'Role deleted.');
  }),

  assignRole: wrap(async (req, res) => {
    if (!req.body.roleId) return sendError(res, ERROR_CODES.VALIDATION, 'roleId required.');
    const tenantId = await resolveCompanyId(req);
    const assigned = await svc.assignRole(req.db, tenantId, req.params.userId, req.body.roleId, { actorUserId: req.user?.id, actorRole: req.operationalUser?.role, isPlatformAdmin: req.user?.is_platform_admin === true });
    eventNotifier.notifyRoleAssigned({
      db: req.db,
      tenantId: req.user.centralTenantId,
      companyId: tenantId,
      userId: req.params.userId,
      roleId: req.body.roleId,
      actorLabel: req.user?.email,
    }).catch(() => {});
    sendSuccess(res, assigned, 'Role assigned.');
  }),
};

