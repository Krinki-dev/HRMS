const ALL_MODULES = [
  'employees','attendance','leave','payroll','compliance',
  'recruitment','performance','training','assets','expenses',
  'reports','settings',
];

const ALL_ACTIONS = ['view','create','edit','delete','export','approve'];

const SPECIAL_ACTIONS = { payroll: ['approve_asset_recovery'] };
const SENSITIVE_ACTIONS = {
  employees: ['view_sensitive', 'edit_sensitive', 'export_sensitive', 'verify_documents'],
  recruitment: ['view_sensitive'],
};
const withSensitiveDefaults = (permissions) => Object.fromEntries(
  ALL_MODULES.map((module) => [module, {
    ...(permissions[module] || {}),
    ...Object.fromEntries((SENSITIVE_ACTIONS[module] || []).map((action) => [action, false])),
    ...Object.fromEntries((SPECIAL_ACTIONS[module] || []).map((action) => [action, false])),
  }])
);
const grantSensitive = (permissions, grants = {}) => {
  const result = withSensitiveDefaults(permissions);
  for (const [module, actions] of Object.entries(grants)) {
    for (const action of actions) {
      if (!SENSITIVE_ACTIONS[module]?.includes(action)) throw new Error('INVALID_SENSITIVE_PERMISSION');
      result[module][action] = true;
    }
  }
  return result;
};
const fullAccess = () => {
  const permissions = grantSensitive(
    Object.fromEntries(ALL_MODULES.map(m => [m, Object.fromEntries(ALL_ACTIONS.map(a => [a, true]))])),
    { employees: SENSITIVE_ACTIONS.employees, recruitment: SENSITIVE_ACTIONS.recruitment },
  );
  permissions.payroll.approve_asset_recovery = true;
  return permissions;
};
const readOnly = () => withSensitiveDefaults(Object.fromEntries(
  ALL_MODULES.map(m => [m, { view: true, create: false, edit: false, delete: false, export: false, approve: false }])
));

const safeJSON = (str, fb = {}) => {
  if (!str) return fb;
  if (typeof str === 'object') return str;
  try { return JSON.parse(str); } catch { return fb; }
};

const normalizeRoleName = (value) => typeof value === 'string' ? value.trim().toLowerCase().replace(/[\s-]+/g, '_') : '';
const assertPermissionCeiling = (requestedPermissions, actorPermissions) => {
  const requested = safeJSON(requestedPermissions, null);
  const allowed = safeJSON(actorPermissions, null);
  if (!requested || typeof requested !== 'object' || Array.isArray(requested) || !allowed || typeof allowed !== 'object' || Array.isArray(allowed)) throw new Error('INVALID_ROLE_PERMISSIONS');
  for (const [module, actions] of Object.entries(requested)) {
    if (!actions || typeof actions !== 'object' || Array.isArray(actions)) throw new Error('INVALID_ROLE_PERMISSIONS');
    for (const [action, enabled] of Object.entries(actions)) if (enabled === true && allowed[module]?.[action] !== true) throw new Error('ROLE_PERMISSION_ESCALATION');
  }
};

const rolesService = {

  list: async (db, companyId) => {
    const roles = await db.roles.findMany({
      where: {
        deleted_at: null,
        OR: [{ company_id: companyId }, { company_id: null, is_system: true }],
      },
      orderBy: { created_at: 'asc' },
    });
    const roleIds = roles.map((role) => role.id);
    const userCounts = roleIds.length
      ? await db.users.groupBy({
          by: ['role_id'],
          where: { company_id: companyId, role_id: { in: roleIds } },
          _count: { _all: true },
        })
      : [];
    const countByRole = new Map(userCounts.map((row) => [row.role_id, row._count._all]));

    return roles.map(r => ({
      id:          r.id,
      name:        r.name,
      description: r.description,
      isSystem:    r.is_system,
      userCount:   countByRole.get(r.id) || 0,
      permissions: safeJSON(r.permissions),
    }));
  },

  create: async (db, companyId, data, actorPermissions) => {
    if (!data.name?.trim()) throw new Error('NAME_REQUIRED');
    if (actorPermissions !== undefined) assertPermissionCeiling(data.permissions || {}, actorPermissions);

    const exists = await db.roles.findFirst({
      where: { company_id: companyId, name: data.name.trim(), deleted_at: null },
    });
    if (exists) throw new Error('DUPLICATE_NAME');

    const permissions = data.permissions || {};

    return db.roles.create({
      data: {
        company_id:  companyId,
        name:        data.name.trim(),
        description: data.description || null,
        permissions: JSON.stringify(permissions),
        is_system:   false,
      },
    });
  },

  update: async (db, companyId, id, data, actorPermissions) => db.$transaction(async (tx) => {
    if (data.permissions !== undefined && actorPermissions !== undefined) assertPermissionCeiling(data.permissions, actorPermissions);
    // Serialize role edits/deletion/assignment against this company-owned row.
    const lockedRoles = await tx.$queryRaw`
      SELECT id, is_system, name, description, permissions
      FROM roles
      WHERE id = ${id}
        AND company_id = ${companyId}
        AND deleted_at IS NULL
      FOR UPDATE
    `;
    const role = lockedRoles[0];
    if (!role) throw new Error('NOT_FOUND');
    if (role.is_system) throw new Error('SYSTEM_ROLE');

    const updated = await tx.roles.updateMany({
      where: { id, company_id: companyId, deleted_at: null, is_system: false },
      data: {
        name:        data.name        || role.name,
        description: data.description ?? role.description,
        permissions: data.permissions ? JSON.stringify(data.permissions) : role.permissions,
      },
    });
    if (updated.count !== 1) throw new Error('NOT_FOUND');
    return tx.roles.findFirst({ where: { id, company_id: companyId, deleted_at: null } });
  }),

  remove: async (db, companyId, id) => db.$transaction(async (tx) => {
    // The same row lock is acquired by assignRole before it links a user. This
    // prevents an assignment from racing between the in-use check and soft delete.
    const lockedRoles = await tx.$queryRaw`
      SELECT id, is_system
      FROM roles
      WHERE id = ${id}
        AND company_id = ${companyId}
        AND deleted_at IS NULL
      FOR UPDATE
    `;
    const role = lockedRoles[0];
    if (!role) throw new Error('NOT_FOUND');
    if (role.is_system) throw new Error('SYSTEM_ROLE');

    const assignedUsers = await tx.users.count({
      where: { role_id: id, company_id: companyId, deleted_at: null },
    });
    if (assignedUsers > 0) throw new Error('ROLE_IN_USE');

    const deleted = await tx.roles.updateMany({
      where: { id, company_id: companyId, deleted_at: null, is_system: false },
      data: { deleted_at: new Date() },
    });
    if (deleted.count !== 1) throw new Error('NOT_FOUND');
    return tx.roles.findFirst({ where: { id, company_id: companyId } });
  }),

  assignRole: async (db, companyId, userId, roleId, actorContext = {}) => db.$transaction(async (tx) => {
    if (actorContext.actorUserId && userId === actorContext.actorUserId) throw new Error('SELF_ROLE_ASSIGNMENT_FORBIDDEN');
    // Lock the destination role first. remove() takes the same lock before its
    // in-use check, so a role cannot be deleted between validation and assign.
    const lockedRoles = await tx.$queryRaw`
      SELECT id, name, is_system
      FROM roles
      WHERE id = ${roleId}
        AND deleted_at IS NULL
        AND (company_id = ${companyId} OR (company_id IS NULL AND is_system = true))
      FOR UPDATE
    `;
    if (!lockedRoles[0]) throw new Error('ROLE_NOT_FOUND');
    const targetIsSuperAdmin = lockedRoles[0].is_system === true && normalizeRoleName(lockedRoles[0].name) === 'super_admin';
    const actorIsSuperAdmin = actorContext.isPlatformAdmin === true || (actorContext.actorRole?.is_system === true && normalizeRoleName(actorContext.actorRole?.name) === 'super_admin');
    if (targetIsSuperAdmin && !actorIsSuperAdmin) throw new Error('SYSTEM_ROLE_ASSIGNMENT_FORBIDDEN');

    // Lock and revalidate the target user in the same transaction as the write.
    const lockedUsers = await tx.$queryRaw`
      SELECT id
      FROM users
      WHERE id = ${userId}
        AND company_id = ${companyId}
        AND deleted_at IS NULL
      FOR UPDATE
    `;
    if (!lockedUsers[0]) throw new Error('USER_NOT_FOUND');

    const assigned = await tx.users.updateMany({
      where: { id: userId, company_id: companyId, deleted_at: null },
      data: { role_id: roleId },
    });
    if (assigned.count !== 1) throw new Error('USER_NOT_FOUND');
    return tx.users.findFirst({
      where: { id: userId, company_id: companyId, deleted_at: null },
      // Never return password hashes, 2FA secrets or token-version state from
      // the role-assignment endpoint.
      select: {
        id: true,
        company_id: true,
        employee_id: true,
        role_id: true,
        name: true,
        email: true,
        phone: true,
        is_active: true,
        is_first_login: true,
        created_at: true,
        updated_at: true,
      },
    });
  }),

  getTemplates: () => [
    {
      name: 'Super Admin',
      description: 'Full access to everything',
      permissions: fullAccess(),
    },
    {
      name: 'HR Admin',
      description: 'Full HR access — employees, attendance, leave, payroll, compliance',
      permissions: grantSensitive(
        Object.fromEntries(ALL_MODULES.map(m => [m, {
          view: true,
          create: ['employees','attendance','leave','payroll','compliance','recruitment','training'].includes(m),
          edit: ['employees','attendance','leave','payroll','compliance','recruitment','training'].includes(m),
          delete: ['employees','attendance','leave'].includes(m),
          export: ['employees','payroll','compliance','reports'].includes(m),
          approve: ['leave','attendance','expenses','performance'].includes(m),
        }])),
        { employees: ['view_sensitive', 'edit_sensitive', 'verify_documents'], recruitment: ['view_sensitive'] },
      ),
    },
    {
      name: 'Manager',
      description: 'View employees, approve leave & attendance for team',
      permissions: withSensitiveDefaults(Object.fromEntries(ALL_MODULES.map(m => [m, {
        view: ['employees','attendance','leave','payroll','performance','training','expenses'].includes(m),
        create: ['attendance','performance'].includes(m),
        edit: ['attendance','performance'].includes(m),
        delete: false,
        export: ['reports'].includes(m),
        approve: ['leave','attendance','expenses','performance'].includes(m),
      }]))),
    },
    {
      name: 'Employee',
      description: 'Self-service only — own records',
      permissions: withSensitiveDefaults(Object.fromEntries(ALL_MODULES.map(m => [m, {
        view: ['attendance','leave','payroll','training','expenses','assets'].includes(m),
        create: ['leave','expenses'].includes(m),
        edit: false,
        delete: false,
        export: ['payroll'].includes(m),
        approve: false,
      }]))),
    },
    {
      name: 'Accountant',
      description: 'Payroll and compliance view + export',
      permissions: (() => {
        const permissions = grantSensitive(
          Object.fromEntries(ALL_MODULES.map(m => [m, {
            view: ['payroll','compliance','expenses','reports'].includes(m),
            create: ['payroll'].includes(m),
            edit: ['payroll'].includes(m),
            delete: false,
            export: ['payroll','compliance','reports','expenses'].includes(m),
            approve: ['expenses'].includes(m),
          }])),
          { employees: ['view_sensitive', 'export_sensitive'] },
        );
        permissions.payroll.approve_asset_recovery = true;
        return permissions;
      })(),
    },
    {
      name: 'Recruiter',
      description: 'Recruitment module only',
      permissions: grantSensitive(
        Object.fromEntries(ALL_MODULES.map(m => [m, {
          view: ['employees','recruitment'].includes(m),
          create: ['recruitment'].includes(m),
          edit: ['recruitment'].includes(m),
          delete: ['recruitment'].includes(m),
          export: ['recruitment'].includes(m),
          approve: false,
        }])),
        { recruitment: ['view_sensitive'] },
      ),
    },
  ],
};

module.exports = rolesService;

