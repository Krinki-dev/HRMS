'use strict';

const logger = require('../../shared/utils/logger');

const CHECKLIST_ITEMS = [
  'Asset Return',
  'IT Access Revocation',
  'Knowledge Transfer / Handover',
  'ID Card / Access Card Return',
  'Pending Dues / Reimbursements Clearance',
];

const MONEY_FIELDS = [
  'salaryAmount',
  'leaveEncashment',
  'gratuity',
  'reimbursements',
  'noticeRecovery',
  'loanRecovery',
];

function money(value, field) {
  const amount = Number(value ?? 0);
  if (!Number.isSafeInteger(amount) || amount < 0 || amount > 1000000000) {
    const error = new Error('INVALID_AMOUNT');
    error.field = field;
    throw error;
  }
  return amount;
}

function assertSeparationOfDuties(settlement, actorId, phase) {
  if (!actorId) throw new Error('SEPARATION_OF_DUTIES_REQUIRED');
  if (phase === 'approve' && settlement.created_by === actorId) throw new Error('SEPARATION_OF_DUTIES_REQUIRED');
  if (phase === 'pay' && (settlement.created_by === actorId || settlement.approved_by === actorId)) throw new Error('SEPARATION_OF_DUTIES_REQUIRED');
}

function calculateTotal(data) {
  const earnings = money(data.salaryAmount, 'salaryAmount')
    + money(data.leaveEncashment, 'leaveEncashment')
    + money(data.gratuity, 'gratuity')
    + money(data.reimbursements, 'reimbursements');
  const recoveries = money(data.noticeRecovery, 'noticeRecovery')
    + money(data.loanRecovery, 'loanRecovery')
    + money(data.assetRecovery, 'assetRecovery');
  if (recoveries > earnings) throw new Error('RECOVERIES_EXCEED_EARNINGS');
  return earnings - recoveries;
}

async function findCompanyEmployee(db, companyId, employeeId, tx = db) {
  const employee = await tx.employees.findFirst({
    where: { id: employeeId, company_id: companyId, deleted_at: null },
    select: {
      id: true, company_id: true, status: true, date_of_joining: true,
      date_of_leaving: true, employee_code: true, first_name: true, last_name: true,
    },
  });
  if (!employee) throw new Error('NOT_FOUND');
  return employee;
}

async function findCompanyExit(db, companyId, employeeId, tx = db) {
  const exit = await tx.employee_exits.findFirst({
    where: { employee_id: employeeId, employee: { company_id: companyId, deleted_at: null } },
    orderBy: { created_at: 'desc' },
    include: { checklist_items: true },
  });
  if (!exit) throw new Error('EXIT_NOT_FOUND');
  return exit;
}

async function findCompanySettlement(tx, companyId, exitId, employeeId) {
  const settlement = await tx.fnf_settlements.findFirst({
    where: { company_id: companyId, exit_id: exitId, employee_id: employeeId },
  });
  if (settlement) return settlement;

  // The company/employee and exit/employee composite references are enforced in PostgreSQL.
  // Keep a count-only fallback so any legacy corrupt row fails closed without loading its payload.
  const anySettlementForExit = await tx.fnf_settlements.count({ where: { exit_id: exitId } });
  if (anySettlementForExit > 0) throw new Error('SETTLEMENT_NOT_FOUND');
  return null;
}

const employeeExitService = {
  async initiateExit(db, companyId, employeeId, data, actorId) {
    if (!['resignation', 'termination', 'retirement', 'absconding', 'contract_end', 'death'].includes(data.separationType)) {
      throw new Error('INVALID_SEPARATION_TYPE');
    }
    const lastWorkingDate = new Date(data.lastWorkingDate);
    if (!data.lastWorkingDate || Number.isNaN(lastWorkingDate.getTime())) throw new Error('INVALID_LAST_WORKING_DATE');
    const noticePeriodDays = Number(data.noticePeriodDays ?? 0);
    if (!Number.isInteger(noticePeriodDays) || noticePeriodDays < 0 || noticePeriodDays > 3650) throw new Error('INVALID_NOTICE_PERIOD');
    return db.$transaction(async (tx) => {
      const employee = await findCompanyEmployee(tx, companyId, employeeId, tx);
      if (employee.date_of_joining) {
        const joiningDay = new Date(employee.date_of_joining);
        const leavingDay = new Date(lastWorkingDate);
        if (new Date(leavingDay.getFullYear(), leavingDay.getMonth(), leavingDay.getDate())
          < new Date(joiningDay.getFullYear(), joiningDay.getMonth(), joiningDay.getDate())) {
          throw new Error('LAST_WORKING_DATE_BEFORE_JOINING');
        }
      }
      if (['terminated', 'resigned', 'retired'].includes(employee.status)) throw new Error('EMPLOYEE_ALREADY_EXITED');
      const existing = await tx.employee_exits.findFirst({
        where: { employee_id: employeeId, employee: { company_id: companyId, deleted_at: null }, status: { not: 'completed' } },
      });
      if (existing) throw new Error('EXIT_ALREADY_OPEN');
      const exit = await tx.employee_exits.create({
        data: {
          employee_id: employeeId,
          separation_type: data.separationType,
          last_working_date: lastWorkingDate,
          notice_period_days: noticePeriodDays,
          notice_served: data.noticeServed === 'partial' || data.noticeServed === 'none' ? data.noticeServed : 'full',
          reason: data.reason ? String(data.reason).slice(0, 2000) : null,
          status: 'initiated',
          created_by: actorId,
        },
      });
      const employeeUpdated = await tx.employees.updateMany({
        where: { id: employeeId, company_id: companyId, status: employee.status, deleted_at: null },
        data: { status: 'notice', date_of_leaving: lastWorkingDate },
      });
      if (employeeUpdated.count !== 1) throw new Error('EMPLOYEE_EXIT_STATE_CHANGED');
      await tx.exit_checklist_items.createMany({
        data: CHECKLIST_ITEMS.map(item_name => ({ exit_id: exit.id, item_name, completed: false })),
      });
      logger.info('[EmployeeExit] Exit initiated', { employeeId, companyId, exitId: exit.id });
      return findCompanyExit(tx, companyId, employeeId, tx);
    }, { isolationLevel: 'Serializable' });
  },

  async getExit(db, companyId, employeeId) {
    await findCompanyEmployee(db, companyId, employeeId);
    return findCompanyExit(db, companyId, employeeId);
  },

  async updateChecklistItem(db, companyId, employeeId, itemId, data, actorId) {
    return db.$transaction(async (tx) => {
      const exit = await findCompanyExit(tx, companyId, employeeId, tx);
      if (exit.status === 'completed' || exit.fnf_processed) throw new Error('EXIT_ALREADY_COMPLETED');
      const item = await tx.exit_checklist_items.findFirst({
        where: { id: itemId, exit_id: exit.id, exit: { employee_id: employeeId, employee: { company_id: companyId, deleted_at: null } } },
      });
      if (!item) throw new Error('CHECKLIST_ITEM_NOT_FOUND');
      const completed = data.completed === true;
      const updated = await tx.exit_checklist_items.updateMany({
        where: { id: item.id, exit_id: exit.id, exit: { employee_id: employeeId, employee: { company_id: companyId, deleted_at: null } } },
        data: {
          completed,
          completed_by: completed ? actorId : null,
          completed_at: completed ? new Date() : null,
          notes: data.notes == null ? item.notes : String(data.notes).slice(0, 2000),
        },
      });
      if (updated.count !== 1) throw new Error('CHECKLIST_ITEM_NOT_FOUND');
      return tx.exit_checklist_items.findFirst({ where: { id: item.id, exit_id: exit.id } });
    });
  },

  async calculateFnF(db, companyId, employeeId) {
    const employee = await findCompanyEmployee(db, companyId, employeeId);
    const exit = await findCompanyExit(db, companyId, employeeId);
    const salary = await db.employee_salaries.findFirst({
      where: {
        employee_id: employeeId,
        effective_to: null,
        salary_structure: { company_id: companyId, deleted_at: null },
      },
      orderBy: { effective_from: 'desc' },
      select: { gross_monthly: true, basic: true, effective_from: true },
    });
    const lwd = exit.last_working_date ? new Date(exit.last_working_date) : null;
    const daysInFinalMonth = lwd ? new Date(lwd.getFullYear(), lwd.getMonth() + 1, 0).getDate() : null;
    const salaryDays = lwd ? lwd.getDate() : 0;
    const estimatedGrossSalary = salary && daysInFinalMonth
      ? Math.round((salary.gross_monthly / daysInFinalMonth) * salaryDays)
      : null;
    const balances = await db.leave_balances.findMany({
      where: {
        company_id: companyId,
        employee_id: employeeId,
        leave_type: { company_id: companyId, deleted_at: null },
      },
      include: { leave_type: true },
    });
    const settlement = await findCompanySettlement(db, companyId, exit.id, employeeId);
    const [approvedAssetRecoveries, pendingAssetRecoveries] = await Promise.all([
      db.asset_allocations.findMany({
        where: { employee_id: employeeId, returned_at: { not: null }, deduct_from_fnf: true,
          deduction_status: 'approved', deduction_fnf_settlement_id: null,
          asset: { company_id: companyId, deleted_at: null } },
        select: { id: true, deduction_amount: true, deduction_reviewed_at: true, deduction_review_note: true },
      }),
      db.asset_allocations.findMany({
        where: { employee_id: employeeId, returned_at: { not: null }, deduct_from_fnf: true,
          deduction_status: 'pending', deduction_fnf_settlement_id: null,
          asset: { company_id: companyId, deleted_at: null } },
        select: { id: true, deduction_amount: true, created_at: true },
      }),
    ]);
    const approvedAssetRecoveryAmount = approvedAssetRecoveries.reduce((sum, item) => sum + money(item.deduction_amount, 'assetRecovery'), 0);
    const pendingAssetRecoveryAmount = pendingAssetRecoveries.reduce((sum, item) => sum + money(item.deduction_amount, 'assetRecovery'), 0);
    return {
      employee: { id: employee.id, employeeCode: employee.employee_code, name: [employee.first_name, employee.last_name].filter(Boolean).join(' ') },
      exit: { id: exit.id, separationType: exit.separation_type, lastWorkingDate: exit.last_working_date, noticePeriodDays: exit.notice_period_days, noticeServed: exit.notice_served, status: exit.status },
      salaryBasis: salary ? { grossMonthly: salary.gross_monthly, basicMonthly: salary.basic, effectiveFrom: salary.effective_from } : null,
      estimatedSalary: estimatedGrossSalary,
      salaryDays,
      daysInFinalMonth,
      leaveBalances: balances.map(b => ({ leaveType: b.leave_type?.name || b.leave_type?.code || 'Leave', balance: Math.max(0, Number(b.opening || 0) + Number(b.accrued || 0) - Number(b.used || 0) - Number(b.pending || 0) - Number(b.lapsed || 0)) })),
      checklist: exit.checklist_items,
      assetRecovery: {
        approvedAmount: approvedAssetRecoveryAmount,
        pendingAmount: pendingAssetRecoveryAmount,
        approvedAllocations: approvedAssetRecoveries,
        pendingAllocations: pendingAssetRecoveries,
      },
      settlement: settlement ? { id: settlement.id, status: settlement.status, totalPayable: settlement.total_payable, assetRecovery: settlement.asset_recovery, approvedAt: settlement.approved_at, paymentDate: settlement.payment_date, paidAt: settlement.processed_at } : null,
      calculationNotice: 'Indicative data only. HR must verify attendance, approved leave encashment policy, gratuity eligibility, reimbursements, loans, notice recovery and applicable statutory rules before entering final amounts. This preview does not calculate statutory gratuity or make a payment.',
    };
  },

  async processSettlement(db, companyId, employeeId, settlementData, actorId) {
    const salaryDays = Number(settlementData.salaryDays ?? 0);
    if (!Number.isInteger(salaryDays) || salaryDays < 0 || salaryDays > 366) throw new Error('INVALID_SALARY_DAYS');
    return db.$transaction(async (tx) => {
      const employee = await findCompanyEmployee(tx, companyId, employeeId, tx);
      const exit = await findCompanyExit(tx, companyId, employeeId, tx);
      if (exit.status === 'completed' || exit.fnf_processed) throw new Error('EXIT_ALREADY_COMPLETED');
      if (exit.checklist_items.some(item => !item.completed)) throw new Error('EXIT_CHECKLIST_INCOMPLETE');
      const prior = await findCompanySettlement(tx, companyId, exit.id, employee.id);
      if (prior) throw new Error('SETTLEMENT_ALREADY_PROCESSED');
      const approvedAssetRecoveries = await tx.asset_allocations.findMany({
        where: { employee_id: employee.id, returned_at: { not: null }, deduct_from_fnf: true,
          deduction_status: 'approved', deduction_fnf_settlement_id: null,
          asset: { company_id: companyId, deleted_at: null } },
        select: { id: true, deduction_amount: true },
      });
      const assetRecovery = approvedAssetRecoveries.reduce((sum, item) => sum + money(item.deduction_amount, 'assetRecovery'), 0);
      const totalPayable = calculateTotal({ ...settlementData, assetRecovery });
      const settlement = await tx.fnf_settlements.create({
        data: {
          company_id: companyId,
          employee_id: employee.id,
          exit_id: exit.id,
          salary_days: salaryDays,
          salary_amount: money(settlementData.salaryAmount, 'salaryAmount'),
          leave_encashment: money(settlementData.leaveEncashment, 'leaveEncashment'),
          gratuity: money(settlementData.gratuity, 'gratuity'),
          reimbursements: money(settlementData.reimbursements, 'reimbursements'),
          notice_recovery: money(settlementData.noticeRecovery, 'noticeRecovery'),
          loan_recovery: money(settlementData.loanRecovery, 'loanRecovery'),
          asset_recovery: assetRecovery,
          total_payable: totalPayable,
          status: 'draft',
          created_by: actorId,
        },
      });
      if (approvedAssetRecoveries.length) {
        const linked = await tx.asset_allocations.updateMany({
          where: {
            id: { in: approvedAssetRecoveries.map((item) => item.id) },
            employee_id: employee.id,
            deduction_status: 'approved',
            deduction_fnf_settlement_id: null,
            asset: { company_id: companyId, deleted_at: null },
          },
          data: { deduction_fnf_settlement_id: settlement.id },
        });
        if (linked.count !== approvedAssetRecoveries.length) throw new Error('ASSET_RECOVERY_SNAPSHOT_CONFLICT');
      }
      logger.info('[EmployeeExit] FnF draft created', { employeeId, companyId, exitId: exit.id, settlementId: settlement.id });
      return settlement;
    }, { isolationLevel: 'Serializable' });
  },

  async approveSettlement(db, companyId, employeeId, actorId) {
    return db.$transaction(async (tx) => {
      await findCompanyEmployee(tx, companyId, employeeId, tx);
      const exit = await findCompanyExit(tx, companyId, employeeId, tx);
      const settlement = await findCompanySettlement(tx, companyId, exit.id, employeeId);
      if (!settlement) throw new Error('SETTLEMENT_NOT_FOUND');
      if (settlement.status !== 'draft') throw new Error('SETTLEMENT_NOT_DRAFT');
      assertSeparationOfDuties(settlement, actorId, 'approve');
      if (exit.status === 'completed' || exit.fnf_processed) throw new Error('EXIT_ALREADY_COMPLETED');
      if (exit.checklist_items.some(item => !item.completed)) throw new Error('EXIT_CHECKLIST_INCOMPLETE');
      const claimed = await tx.fnf_settlements.updateMany({
        where: { id: settlement.id, company_id: companyId, exit_id: exit.id, employee_id: employeeId, status: 'draft', created_by: { not: actorId } },
        data: { status: 'approved', approved_by: actorId, approved_at: new Date() },
      });
      if (claimed.count !== 1) throw new Error('SETTLEMENT_NOT_DRAFT');
      return tx.fnf_settlements.findFirst({ where: { id: settlement.id, company_id: companyId, exit_id: exit.id, employee_id: employeeId } });
    }, { isolationLevel: 'Serializable' });
  },

  async recordSettlementPayment(db, companyId, employeeId, paymentData, actorId) {
    const reference = String(paymentData.paymentReference || '').trim();
    if (!reference || reference.length > 120) throw new Error('INVALID_PAYMENT_REFERENCE');
    const paymentDate = paymentData.paymentDate ? new Date(paymentData.paymentDate) : new Date();
    if (Number.isNaN(paymentDate.getTime()) || paymentDate.getTime() > Date.now() + 86400000) throw new Error('INVALID_PAYMENT_DATE');
    const notes = paymentData.notes == null ? null : String(paymentData.notes).slice(0, 1000);
    return db.$transaction(async (tx) => {
      const employee = await findCompanyEmployee(tx, companyId, employeeId, tx);
      const exit = await findCompanyExit(tx, companyId, employeeId, tx);
      const settlement = await findCompanySettlement(tx, companyId, exit.id, employeeId);
      if (!settlement) throw new Error('SETTLEMENT_NOT_FOUND');
      if (settlement.status !== 'approved') throw new Error('SETTLEMENT_NOT_APPROVED');
      assertSeparationOfDuties(settlement, actorId, 'pay');
      if (exit.status === 'completed' || exit.fnf_processed) throw new Error('EXIT_ALREADY_COMPLETED');
      const claimed = await tx.fnf_settlements.updateMany({
        where: { id: settlement.id, company_id: companyId, exit_id: exit.id, employee_id: employeeId, status: 'approved', created_by: { not: actorId }, approved_by: { not: actorId } },
        data: { status: 'paid', payment_reference: reference, payment_date: paymentDate, payment_notes: notes, processed_by: actorId, processed_at: new Date() },
      });
      if (claimed.count !== 1) throw new Error('SETTLEMENT_NOT_APPROVED');
      const paid = await tx.fnf_settlements.findFirst({ where: { id: settlement.id, company_id: companyId, employee_id: employeeId } });
      const terminalStatus = exit.separation_type === 'retirement' ? 'retired'
        : exit.separation_type === 'resignation' ? 'resigned' : 'terminated';
      const employeeUpdated = await tx.employees.updateMany({
        where: { id: employee.id, company_id: companyId, status: employee.status, deleted_at: null },
        data: { status: terminalStatus, date_of_leaving: exit.last_working_date },
      });
      if (employeeUpdated.count !== 1) throw new Error('EMPLOYEE_EXIT_STATE_CHANGED');
      await tx.users.updateMany({
        where: { employee_id: employee.id, company_id: companyId },
        data: { is_active: false },
      });
      const exitUpdated = await tx.employee_exits.updateMany({
        where: { id: exit.id, employee_id: employee.id, employee: { company_id: companyId, deleted_at: null }, status: { not: 'completed' }, fnf_processed: false },
        data: { status: 'completed', fnf_processed: true },
      });
      if (exitUpdated.count !== 1) throw new Error('EXIT_ALREADY_COMPLETED');
      logger.info('[EmployeeExit] FnF payment recorded', { employeeId, companyId, exitId: exit.id, settlementId: paid.id });
      return paid;
    }, { isolationLevel: 'Serializable' });
  },
};

module.exports = employeeExitService;
module.exports._test = { money, calculateTotal, assertSeparationOfDuties, findCompanyEmployee, findCompanyExit, findCompanySettlement };
