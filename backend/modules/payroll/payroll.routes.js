const express  = require('express');
const router   = express.Router();
const auth     = require('../../shared/middleware/auth');
const requireCompanyContext = require('../../shared/middleware/requireCompanyContext');
const requireSetupComplete = require('../../shared/middleware/requireSetupComplete');
const requireTrustedHRDataAccess = require('../../shared/middleware/requireTrustedHRDataAccess');
const { checkPermission, checkSensitivePermission, checkModuleEnabled }  = require('../../shared/middleware/permission');
const c        = require('./payroll.controller');

router.use(auth);
router.use(requireCompanyContext);
router.use(checkModuleEnabled('payroll'));

function serializeSelfServicePayslip(p) {
  return {
    id: p.id,
    month: p.month,
    year: p.year,
    working_days: p.working_days,
    present_days: p.present_days,
    lop_days: p.lop_days,
    paid_days: p.paid_days,
    basic: p.basic,
    hra: p.hra,
    da: p.da,
    ta: p.ta,
    special_allowance: p.special_allowance,
    other_earnings: p.other_earnings,
    gross: p.gross,
    pf_employee: p.pf_employee,
    esi_employee: p.esi_employee,
    pt: p.pt,
    tds: p.tds,
    lwf_employee: p.lwf_employee,
    other_deductions: p.other_deductions,
    total_deductions: p.total_deductions,
    net_salary: p.net_salary,
    pf_employer: p.pf_employer,
    esi_employer: p.esi_employer,
    is_published: p.is_published,
  };
}

async function requireActiveSessionEmployee(req, res) {
  const employeeId = req.user?.employeeId;
  if (!employeeId) {
    res.status(400).json({ success: false, message: 'No employee linked to this account' });
    return null;
  }
  const employee = await req.db.employees.findFirst({
    where: {
      id: employeeId,
      company_id: req.user.companyId,
      deleted_at: null,
      status: { in: ['active', 'probation', 'notice'] },
    },
    select: { id: true },
  });
  if (!employee) {
    res.status(403).json({ success: false, message: 'Employee account is not active for this company.' });
    return null;
  }
  return employee.id;
}

router.get('/my-salary', async (req, res) => {
  try {
    const empId = await requireActiveSessionEmployee(req, res);
    if (!empId) return;
    const salary = await req.db.employee_salaries.findFirst({
      where: {
        company_id: req.user.companyId,
        employee_id: empId,
        employee: { company_id: req.user.companyId, deleted_at: null },
        salary_structure: { company_id: req.user.companyId, deleted_at: null },
        effective_from: { lte: new Date() },
        effective_to: null,
      },
      orderBy: { effective_from: 'desc' },
      select: { ctc_annual: true },
    });
    return res.json({ success: true, data: { ctcAnnual: salary?.ctc_annual ?? null } });
  } catch (err) {
    console.error('[my-salary]', err);
    return res.status(500).json({ success: false, message: 'Failed to fetch employee salary summary' });
  }
});

router.get('/my-payslips', async (req, res) => {
  try {
    const empId = await requireActiveSessionEmployee(req, res);
    if (!empId) return;

    const payslips = await req.db.payslips.findMany({
      where: {
        company_id: req.user.companyId,
        employee_id: empId,
        employee: { company_id: req.user.companyId, deleted_at: null },
        is_published: true,
        deleted_at: null,
      },
      orderBy: [{ year: 'desc' }, { month: 'desc' }],
      take: 24,
      include: { payroll_run: { select: { month: true, year: true, status: true } } },
    });

    return res.json({ success: true, data: payslips.map(serializeSelfServicePayslip) });
  } catch (err) {
    console.error('[my-payslips]', err);
    return res.status(500).json({ success: false, message: 'Failed to fetch payslips' });
  }
});

router.get('/my-payslips/:month/:year', async (req, res) => {
  try {
    const empId = await requireActiveSessionEmployee(req, res);
    if (!empId) return;
    const month = Number(req.params.month);
    const year = Number(req.params.year);
    if (!Number.isInteger(month) || month < 1 || month > 12 || !Number.isInteger(year) || year < 2000 || year > 2200) {
      return res.status(400).json({ success: false, message: 'Invalid payslip period.' });
    }

    const payslip = await req.db.payslips.findFirst({
      where: {
        company_id: req.user.companyId,
        employee_id: empId,
        employee: { company_id: req.user.companyId, deleted_at: null },
        month,
        year,
        is_published: true,
        deleted_at: null,
      },
    });

    if (!payslip) return res.status(404).json({ success: false, message: 'Payslip not found' });
    return res.json({ success: true, data: serializeSelfServicePayslip(payslip) });
  } catch (err) {
    return res.status(500).json({ success: false, message: 'Failed to fetch payslip' });
  }
});

router.get('/dashboard', requireTrustedHRDataAccess, checkPermission('payroll', 'view'), c.dashboard);

router.get('/runs',                     requireTrustedHRDataAccess, checkPermission('payroll', 'view'),   c.listRuns);
router.post(
  '/runs',
  requireSetupComplete,
  checkPermission('payroll', 'create'),
  c.createRun
);
router.get('/runs/:runId',              requireTrustedHRDataAccess, checkPermission('payroll', 'view'),   c.getRun);
router.post(
  '/runs/:runId/process',
  requireSetupComplete,
  checkPermission('payroll', 'create'),
  c.processRun
);
router.post(
  '/runs/:runId/lock',
  requireSetupComplete,
  checkPermission('payroll', 'create'),
  c.lockRun
);
router.post(
  '/runs/:runId/publish',
  requireSetupComplete,
  checkPermission('payroll', 'create'),
  c.publishRun
);
router.post(
  '/runs/:runId/retry-deliveries',
  requireSetupComplete,
  checkPermission('payroll', 'create'),
  c.retryPublicationDeliveries
);
router.delete(
  '/runs/:runId',
  requireSetupComplete,
  checkPermission('payroll', 'delete'),
  c.deleteRun
);

router.get('/runs/:runId/payslips',          requireTrustedHRDataAccess, checkPermission('payroll', 'view'),   c.listPayslips);
router.get('/runs/:runId/payslips/:empId',   requireTrustedHRDataAccess, checkPermission('payroll', 'view'),   c.getPayslip);
router.put(
  '/runs/:runId/payslips/:empId',
  requireSetupComplete,
  checkPermission('payroll', 'edit'),
  c.updatePayslip
);

router.post(
  '/runs/:runId/bonuses',
  requireSetupComplete,
  checkPermission('payroll', 'create'),
  c.addBonus
);
router.delete(
  '/runs/:runId/bonuses/:id',
  requireSetupComplete,
  checkPermission('payroll', 'delete'),
  c.removeBonus
);

router.get('/salary-structures',     checkPermission('payroll', 'view'),   c.listSalaryStructures);
router.post(
  '/salary-structures',
  requireSetupComplete,
  checkPermission('payroll', 'create'),
  c.createSalaryStructure
);
router.put(
  '/salary-structures/:id',
  requireSetupComplete,
  checkPermission('payroll', 'edit'),
  c.updateSalaryStructure
);
router.delete(
  '/salary-structures/:id',
  requireSetupComplete,
  checkPermission('payroll', 'delete'),
  c.deleteSalaryStructure
);

router.get('/employee-salaries/:empId', requireTrustedHRDataAccess, checkPermission('payroll', 'view'),   c.getEmployeeSalary);
router.post(
  '/employee-salaries',
  requireSetupComplete,
  checkPermission('payroll', 'create'),
  c.setEmployeeSalary
);

router.get('/reports/monthly',       requireTrustedHRDataAccess, checkPermission('payroll', 'view'), c.monthlyReport);
router.get('/reports/bank-transfer', checkPermission('payroll', 'view'), checkSensitivePermission('employees', 'view_sensitive'), c.bankTransferReport);
router.get('/reports/pf-statement',  checkPermission('payroll', 'view'), checkSensitivePermission('employees', 'view_sensitive'), c.pfStatement);
router.get('/reports/esi-statement', checkPermission('payroll', 'view'), checkSensitivePermission('employees', 'view_sensitive'), c.esiStatement);

module.exports = router;

