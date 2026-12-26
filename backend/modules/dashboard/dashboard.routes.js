const express = require('express');
const router  = express.Router();
const auth    = require('../../shared/middleware/auth');
const requireCompanyContext = require('../../shared/middleware/requireCompanyContext');
const requireSettingsAdminRole = require('../../shared/middleware/requireSettingsAdminRole');
const { checkPermission } = require('../../shared/middleware/permission');
const { sendSuccess, sendError } = require('../../shared/utils/response');

router.use(auth);
router.use(requireCompanyContext);
// Company-wide HR statistics and audit activity are restricted to protected
// HR-admin system roles, with an explicit reports.view permission as defense in depth.
router.use(requireSettingsAdminRole, checkPermission('reports', 'view'));

router.get('/stats', async (req, res) => {
  try {
    const db        = req.db;           
    const companyId = req.user?.companyId;

    if (!db) {
      return sendError(res, 'ERR_DASHBOARD', 'Database client not available', 500);
    }
    if (!companyId) {
      return sendError(res, 'ERR_DASHBOARD', 'Company ID not found on request', 400);
    }

    const today     = new Date();
    const todayStr  = today.toISOString().split('T')[0];
    const todayStart = new Date(todayStr + 'T00:00:00.000Z');
    const todayEnd   = new Date(todayStr + 'T23:59:59.999Z');

    let totalEmployees = 0;
    try {
      totalEmployees = await db.employees.count({
        where: { company_id: companyId, status: 'active', deleted_at: null },
      });
    } catch (e) {
      console.error('[Dashboard/stats] totalEmployees count failed:', e.message);
    }

    let presentToday = 0;
    try {
      presentToday = await db.attendance.count({
        where: {
          date: { gte: todayStart, lte: todayEnd },
          status: { in: ['present', 'half_day'] },
          employee: { is: { company_id: companyId, deleted_at: null } },
        },
      });
    } catch (e) {
      console.error('[Dashboard/stats] presentToday count failed:', e.message);
    }

    let onLeaveToday = 0;
    try {
      onLeaveToday = await db.leave_applications.count({
        where: {
          status: 'approved',
          from_date: { lte: todayEnd },
          to_date: { gte: todayStart },
          employee: { is: { company_id: companyId, deleted_at: null } },
          leave_type: { is: { company_id: companyId, deleted_at: null } },
        },
      });
    } catch (e) {
      console.error('[Dashboard/stats] onLeaveToday count failed:', e.message);
    }

    let openPositions = 0;
    try {
      openPositions = await db.job_requisitions.count({
        where: { company_id: companyId, status: 'open', deleted_at: null },
      });
    } catch (e) {
      console.error('[Dashboard/stats] openPositions count failed:', e.message);
    }

    let pendingLeaves = 0;
    try {
      pendingLeaves = await db.leave_applications.count({
        where: {
          status: 'pending',
          employee: { company_id: companyId, deleted_at: null },
          leave_type: { company_id: companyId, deleted_at: null },
        },
      });
    } catch (e) {
      console.error('[Dashboard/stats] pendingLeaves count failed:', e.message);
    }

    let upcomingBirthdays = [];
    try {
      const allEmps = await db.employees.findMany({
        where: {
          company_id: companyId,
          status: 'active',
          deleted_at: null,
          date_of_birth: { not: null },
        },
        select: {
          id:             true,
          first_name:     true,
          last_name:      true,
          date_of_birth:  true,
          employee_code:  true,
        },
      });

      const sevenDaysMs = 7 * 24 * 60 * 60 * 1000;
      upcomingBirthdays = allEmps
        .filter(e => {
          if (!e.date_of_birth) return false;
          const dob      = new Date(e.date_of_birth);
          const thisYear = new Date(today.getFullYear(), dob.getMonth(), dob.getDate());
          
          const target   = thisYear < today
            ? new Date(today.getFullYear() + 1, dob.getMonth(), dob.getDate())
            : thisYear;
          const diff = target - today;
          return diff >= 0 && diff <= sevenDaysMs;
        })
        .slice(0, 5)
        .map(e => ({
          id:   e.id,
          name: `${e.first_name} ${e.last_name}`.trim(),
        }));
    } catch (e) {
      console.error('[Dashboard/stats] upcomingBirthdays failed:', e.message);
    }

    return sendSuccess(res, {
      totalEmployees,
      presentToday,
      onLeaveToday,
      openPositions,
      pendingLeaves,
      upcomingBirthdays,
    });

  } catch (err) {
    console.error('[Dashboard/stats] Unexpected error:', err.message);
    return sendError(res, 'ERR_DASHBOARD', err.message, 500);
  }
});

router.get('/activity', async (req, res) => {
  try {
    const db        = req.db;
    const companyId = req.user?.companyId;

    if (!db || !companyId) {
      return sendSuccess(res, { logs: [] });
    }

    let logs = [];
    try {
      const rows = await db.audit_logs.findMany({
        where: { company_id: companyId },
        orderBy: { created_at: 'desc' },
        take: 10,
      });
      const userIds = [...new Set(rows.map((row) => row.user_id).filter(Boolean))];
      const users = userIds.length ? await db.users.findMany({
        where: { id: { in: userIds }, company_id: companyId, deleted_at: null },
        select: { id: true, email: true, employee_id: true },
      }) : [];
      const employeeIds = [...new Set(users.map((user) => user.employee_id).filter(Boolean))];
      const employees = employeeIds.length ? await db.employees.findMany({
        where: { id: { in: employeeIds }, company_id: companyId, deleted_at: null },
        select: { id: true, work_email: true, first_name: true, last_name: true },
      }) : [];
      const userMap = new Map(users.map((user) => [user.id, user]));
      const employeeMap = new Map(employees.map((employee) => [employee.id, employee]));

      logs = rows.map((row) => {
        const user = userMap.get(row.user_id);
        const employee = user?.employee_id ? employeeMap.get(user.employee_id) : null;
        return {
          id: row.id,
          action: row.action,
          module: row.module,
          recordId: row.record_id,
          createdAt: row.created_at,
          actor: employee ? {
            email: employee.work_email || user.email,
            name: `${employee.first_name} ${employee.last_name}`.trim(),
          } : { name: user?.email || 'System' },
        };
      });
    } catch (e) {
      console.error('[Dashboard/activity] audit_logs query failed:', e.message);
      
    }

    return sendSuccess(res, { logs });

  } catch (err) {
    console.error('[Dashboard/activity] Unexpected error:', err.message);
    return sendError(res, 'ERR_DASHBOARD', err.message, 500);
  }
});

module.exports = router;

