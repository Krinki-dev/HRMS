'use strict';

const { isTrustedSystemRole, normalizeRoleName } = require('./isTrustedSystemRole');

const HR_DATA_ROLES = new Set(['super_admin', 'admin', 'hr_admin', 'hr_manager']);
const MANAGER_ROLES = new Set(['manager', 'supervisor', 'plant_manager']);
const ACTIVE_EMPLOYEE_STATUSES = ['active', 'probation', 'notice'];

async function resolveEmployeeDataScope(db, companyId, actor = {}) {
  if (actor.isPlatformAdmin === true || isTrustedSystemRole(actor.operationalUser, HR_DATA_ROLES)) {
    return { isHR: true, employeeIds: null, roleName: null };
  }
  const employeeId = actor.employeeId || null;
  if (!employeeId) return { isHR: false, employeeIds: [], roleName: null };
  const roleName = normalizeRoleName(actor.operationalUser?.role?.name);
  const employee = await db.employees.findFirst({
    where: { id: employeeId, company_id: companyId, deleted_at: null, status: { in: ACTIVE_EMPLOYEE_STATUSES } },
    select: { id: true, branch_id: true, department_id: true },
  });
  if (!employee) return { isHR: false, employeeIds: [], roleName };
  if (!MANAGER_ROLES.has(roleName)) return { isHR: false, employeeIds: [employee.id], roleName };
  if (!employee.branch_id || (roleName !== 'plant_manager' && !employee.department_id)) {
    return { isHR: false, employeeIds: [employee.id], roleName };
  }
  const reportWhere = {
    company_id: companyId,
    reporting_to: employee.id,
    branch_id: employee.branch_id,
    deleted_at: null,
    status: { in: ACTIVE_EMPLOYEE_STATUSES },
  };
  if (roleName !== 'plant_manager') reportWhere.department_id = employee.department_id;
  const reports = await db.employees.findMany({ where: reportWhere, select: { id: true } });
  return { isHR: false, employeeIds: [...new Set([employee.id, ...reports.map((report) => report.id)])], roleName };
}

module.exports = { resolveEmployeeDataScope, HR_DATA_ROLES, MANAGER_ROLES };
