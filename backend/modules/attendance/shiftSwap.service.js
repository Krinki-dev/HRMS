'use strict';

const { normalizeRoleName } = require('../../shared/utils/isTrustedSystemRole');

const APPROVER_ROLES = new Set(['manager', 'supervisor', 'plant_manager']);

function parseDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new Error('INVALID_SHIFT_DATE');
  const date = new Date(`${value}T00:00:00.000Z`);
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== value) throw new Error('INVALID_SHIFT_DATE');
  const now = new Date(); now.setMinutes(now.getMinutes() + 330);
  if (value < now.toISOString().slice(0, 10)) throw new Error('PAST_SHIFT_DATE');
  return date;
}

async function getAssignment(tx, companyId, employeeId, date) {
  return tx.employee_shifts.findFirst({
    where: {
      company_id: companyId,
      employee_id: employeeId,
      effective_from: { lte: date },
      OR: [{ effective_to: null }, { effective_to: { gte: date } }],
      deleted_at: null,
      shift: { company_id: companyId, deleted_at: null, is_active: true },
    },
    include: { shift: true },
    orderBy: { effective_from: 'desc' },
  });
}

async function assertCompanyActor(tx, companyId, actor) {
  if (!actor?.userId) throw new Error('EMPLOYEE_LOGIN_REQUIRED');
  const user = await tx.users.findFirst({
    where: { id: actor.userId, company_id: companyId, is_active: true, deleted_at: null },
    select: { id: true },
  });
  if (!user) throw new Error('NOT_FOUND');
}

async function assertManagerScope(tx, companyId, actor, employeeIds) {
  const roleName = normalizeRoleName(actor.operationalUser?.role?.name);
  if (!APPROVER_ROLES.has(roleName) || !actor.employeeId) throw new Error('SHIFT_SWAP_APPROVAL_FORBIDDEN');
  const managerRows = await tx.$queryRaw`
    SELECT id, branch_id, department_id FROM employees
    WHERE id = ${actor.employeeId} AND company_id = ${companyId}
      AND status = 'active' AND deleted_at IS NULL FOR SHARE
  `;
  const manager = managerRows[0];
  if (!manager?.branch_id || (roleName !== 'plant_manager' && !manager.department_id)) {
    throw new Error('SHIFT_SWAP_APPROVAL_FORBIDDEN');
  }
  const scoped = await tx.$queryRaw`
    WITH RECURSIVE reports AS (
      SELECT id, reporting_to, branch_id, department_id, ARRAY[id::text] AS path, 0 AS depth
      FROM employees
      WHERE id = ${actor.employeeId} AND company_id = ${companyId}
        AND status = 'active' AND deleted_at IS NULL
      UNION ALL
      SELECT e.id, e.reporting_to, e.branch_id, e.department_id,
             reports.path || e.id::text, reports.depth + 1
      FROM employees e
      JOIN reports ON e.reporting_to = reports.id
      WHERE e.company_id = ${companyId} AND e.status = 'active'
        AND e.deleted_at IS NULL AND reports.depth < 32
        AND NOT (e.id::text = ANY(reports.path))
    )
    SELECT id FROM reports
    WHERE depth > 0 AND branch_id = ${manager.branch_id}
      AND (${roleName === 'plant_manager'}::boolean OR department_id = ${manager.department_id})
  `;
  const allowed = new Set(scoped.map((row) => row.id));
  if (employeeIds.some((id) => !allowed.has(id))) throw new Error('SHIFT_SWAP_APPROVAL_FORBIDDEN');
}

async function audit(tx, companyId, actor, action, request, oldStatus, newStatus) {
  await tx.audit_logs.create({ data: {
    company_id: companyId,
    user_id: actor.userId,
    module: 'attendance',
    action,
    record_type: 'shift_swap_request',
    record_id: request.id,
    old_values: JSON.stringify({ status: oldStatus }),
    new_values: JSON.stringify({ status: newStatus, shiftDate: request.shift_date, requesterEmployeeId: request.requester_employee_id, targetEmployeeId: request.target_employee_id }),
  }});
}

const service = {
  eligible: async (db, companyId, actor, shiftDate) => {
    if (!actor.employeeId) throw new Error('EMPLOYEE_LOGIN_REQUIRED');
    const date = parseDate(shiftDate);
    const employee = await db.employees.findFirst({ where: { id: actor.employeeId, company_id: companyId, status: 'active', deleted_at: null }, select: { branch_id: true, department_id: true } });
    if (!employee) throw new Error('NOT_FOUND');
    const candidates = await db.employees.findMany({
      where: { company_id: companyId, status: 'active', deleted_at: null, id: { not: actor.employeeId }, branch_id: employee.branch_id, department_id: employee.department_id },
      select: { id: true, first_name: true, last_name: true, employee_code: true }, orderBy: [{ first_name: 'asc' }, { last_name: 'asc' }], take: 200,
    });
    const eligible = [];
    for (const candidate of candidates) {
      const assignment = await getAssignment(db, companyId, candidate.id, date);
      if (assignment) eligible.push({ ...candidate, shift: { id: assignment.shift.id, name: assignment.shift.name, start_time: assignment.shift.start_time, end_time: assignment.shift.end_time } });
    }
    return eligible;
  },
  list: async (db, companyId, actor) => {
    if (!actor.employeeId) return [];
    const own = await db.shift_swap_requests.findMany({
      where: { company_id: companyId, OR: [{ requester_employee_id: actor.employeeId }, { target_employee_id: actor.employeeId }] },
      include: {
        requester_employee: { select: { id: true, first_name: true, last_name: true, employee_code: true } },
        target_employee: { select: { id: true, first_name: true, last_name: true, employee_code: true } },
        requester_shift: { select: { name: true, start_time: true, end_time: true } },
        target_shift: { select: { name: true, start_time: true, end_time: true } },
      },
      orderBy: { created_at: 'desc' },
      take: 100,
    });
    const roleName = normalizeRoleName(actor.operationalUser?.role?.name);
    if (!APPROVER_ROLES.has(roleName) || !actor.employeeId) return own;
    const candidates = await db.shift_swap_requests.findMany({
      where: { company_id: companyId, status: 'pending_approval' },
      include: { requester_employee: { select: { id: true, first_name: true, last_name: true, employee_code: true } }, target_employee: { select: { id: true, first_name: true, last_name: true, employee_code: true } }, requester_shift: { select: { name: true, start_time: true, end_time: true } }, target_shift: { select: { name: true, start_time: true, end_time: true } } },
      orderBy: { created_at: 'asc' }, take: 200,
    });
    const managerInbox = [];
    for (const request of candidates) {
      try { await db.$transaction((tx) => assertManagerScope(tx, companyId, actor, [request.requester_employee_id, request.target_employee_id])); managerInbox.push(request); }
      catch (error) { if (error.message !== 'SHIFT_SWAP_APPROVAL_FORBIDDEN') throw error; }
    }
    return [...own, ...managerInbox.filter((item) => !own.some((mine) => mine.id === item.id))];
  },

  create: async (db, companyId, actor, data) => {
    if (!actor.userId || !actor.employeeId) throw new Error('EMPLOYEE_LOGIN_REQUIRED');
    const targetId = data.targetEmployeeId;
    if (!targetId || targetId === actor.employeeId) throw new Error('INVALID_SWAP_TARGET');
    const date = parseDate(data.shiftDate);
    return db.$transaction(async (tx) => {
      await assertCompanyActor(tx, companyId, actor);
      const employees = await tx.employees.findMany({
        where: { id: { in: [actor.employeeId, targetId] }, company_id: companyId, status: 'active', deleted_at: null },
        select: { id: true, branch_id: true, department_id: true },
      });
      if (employees.length !== 2) throw new Error('NOT_FOUND');
      if (employees[0].branch_id !== employees[1].branch_id || employees[0].department_id !== employees[1].department_id) throw new Error('SWAP_SCOPE_MISMATCH');
      const [requesterAssignment, targetAssignment] = await Promise.all([
        getAssignment(tx, companyId, actor.employeeId, date),
        getAssignment(tx, companyId, targetId, date),
      ]);
      if (!requesterAssignment || !targetAssignment) throw new Error('SHIFT_ASSIGNMENT_REQUIRED');
      if (requesterAssignment.shift_id === targetAssignment.shift_id) throw new Error('SAME_SHIFT');
      const existing = await tx.shift_swap_requests.findFirst({
        where: {
          company_id: companyId, shift_date: date,
          status: { in: ['pending_peer', 'pending_approval', 'approved'] },
          OR: [
            { requester_employee_id: actor.employeeId, target_employee_id: targetId },
            { requester_employee_id: targetId, target_employee_id: actor.employeeId },
          ],
        },
      });
      if (existing) throw new Error('SWAP_ALREADY_EXISTS');
      const request = await tx.shift_swap_requests.create({ data: {
        company_id: companyId,
        requester_employee_id: actor.employeeId,
        target_employee_id: targetId,
        requester_shift_id: requesterAssignment.shift_id,
        target_shift_id: targetAssignment.shift_id,
        shift_date: date,
        reason: typeof data.reason === 'string' ? data.reason.trim().slice(0, 500) || null : null,
        status: 'pending_peer',
      }});
      await audit(tx, companyId, actor, 'shift_swap.request', request, null, 'pending_peer');
      return request;
    }, { isolationLevel: 'Serializable' });
  },

  respond: async (db, companyId, actor, id, decision, reason = null) => db.$transaction(async (tx) => {
    await assertCompanyActor(tx, companyId, actor);
    const request = await tx.shift_swap_requests.findFirst({ where: { id, company_id: companyId } });
    if (!request || request.target_employee_id !== actor.employeeId || request.status !== 'pending_peer') throw new Error('NOT_FOUND');
    const next = decision === 'accept' ? 'pending_approval' : 'rejected';
    const changed = await tx.shift_swap_requests.updateMany({
      where: { id, company_id: companyId, status: 'pending_peer', target_employee_id: actor.employeeId },
      data: { status: next, peer_responded_at: new Date(), ...(next === 'rejected' ? { rejection_reason: reason || 'Peer declined the request.' } : {}) },
    });
    if (changed.count !== 1) throw new Error('SWAP_STATE_CONFLICT');
    await audit(tx, companyId, actor, `shift_swap.peer_${decision}`, request, 'pending_peer', next);
    return { ...request, status: next };
  }),

  decide: async (db, companyId, actor, id, decision, reason = null) => db.$transaction(async (tx) => {
    await assertCompanyActor(tx, companyId, actor);
    const request = await tx.shift_swap_requests.findFirst({ where: { id, company_id: companyId } });
    if (!request || request.status !== 'pending_approval') throw new Error('NOT_FOUND');
    await assertManagerScope(tx, companyId, actor, [request.requester_employee_id, request.target_employee_id]);
    if (decision === 'reject') {
      const changed = await tx.shift_swap_requests.updateMany({
        where: { id, company_id: companyId, status: 'pending_approval' },
        data: { status: 'rejected', approved_by: actor.userId, approved_at: new Date(), rejection_reason: reason || 'Manager declined the request.' },
      });
      if (changed.count !== 1) throw new Error('SWAP_STATE_CONFLICT');
      await audit(tx, companyId, actor, 'shift_swap.manager_reject', request, 'pending_approval', 'rejected');
      return { ...request, status: 'rejected' };
    }

    const [a, b] = await Promise.all([
      getAssignment(tx, companyId, request.requester_employee_id, request.shift_date),
      getAssignment(tx, companyId, request.target_employee_id, request.shift_date),
    ]);
    if (!a || !b || a.shift_id !== request.requester_shift_id || b.shift_id !== request.target_shift_id) {
      throw new Error('SHIFT_CHANGED_SINCE_REQUEST');
    }
    await tx.employee_shift_overrides.createMany({ data: [
      { company_id: companyId, employee_id: request.requester_employee_id, shift_id: request.target_shift_id, shift_date: request.shift_date, shift_swap_request_id: request.id },
      { company_id: companyId, employee_id: request.target_employee_id, shift_id: request.requester_shift_id, shift_date: request.shift_date, shift_swap_request_id: request.id },
    ]});
    const changed = await tx.shift_swap_requests.updateMany({
      where: { id, company_id: companyId, status: 'pending_approval' },
      data: { status: 'approved', approved_by: actor.userId, approved_at: new Date() },
    });
    if (changed.count !== 1) throw new Error('SWAP_STATE_CONFLICT');
    await audit(tx, companyId, actor, 'shift_swap.approve', request, 'pending_approval', 'approved');
    return { ...request, status: 'approved' };
  }, { isolationLevel: 'Serializable' }),
};

module.exports = service;
