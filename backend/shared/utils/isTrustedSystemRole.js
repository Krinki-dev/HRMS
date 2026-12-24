'use strict';

function normalizeRoleName(name) {
  return typeof name === 'string'
    ? name.trim().toLowerCase().replace(/[\\s-]+/g, '_')
    : '';
}

/**
 * Trust only a role record resolved from the active Operational database.
 * A tenant-controlled display name is never an authorization credential.
 */
function isTrustedSystemRole(operationalUser, allowedRoles) {
  const role = operationalUser?.role;
  if (role?.is_system !== true || role?.deleted_at) return false;
  return allowedRoles.has(normalizeRoleName(role.name));
}

module.exports = { normalizeRoleName, isTrustedSystemRole };
