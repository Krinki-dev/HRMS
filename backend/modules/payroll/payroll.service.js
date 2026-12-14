const logger = require('../../shared/utils/logger');
const emailService = require('../../shared/utils/emailService');
const { randomUUID } = require('node:crypto');

const payrollService = {

  getDashboard: async (db, companyId) => {
    const now       = new Date();
    const thisMonth = now.getMonth() + 1;
    const thisYear  = now.getFullYear();
    const lastMonth = thisMonth === 1 ? 12 : thisMonth - 1;
    const lastYear  = thisMonth === 1 ? thisYear - 1 : thisYear;

    const [currentRun, lastRun, totalEmployees, pendingSalaries] = await Promise.all([
      db.payroll_runs.findFirst({
        where: { company_id: companyId, month: thisMonth, year: thisYear },
      }),
      db.payroll_runs.findFirst({
        where: { company_id: companyId, month: lastMonth, year: lastYear },
      }),
      db.employees.count({
        where: { company_id: companyId, status: 'active', deleted_at: null },
      }),
      
      db.employees.count({
        where: {
          company_id:  companyId,
          status:      'active',
          deleted_at:  null,
          salaries:    { none: {} },
        },
      }),
    ]);

    return {
      currentMonth: { month: thisMonth, year: thisYear, run: currentRun, status: currentRun?.status || 'not_started' },
      lastMonth:    { month: lastMonth,  year: lastYear,  run: lastRun,  totalNet: lastRun?.total_net || 0, totalGross: lastRun?.total_gross || 0 },
      totalEmployees,
      pendingSalaries,
    };
  },

  listRuns: async (db, companyId, query = {}) => {
    const limit = Math.min(parseInt(query.limit) || 12, 24);
    const where = { company_id: companyId };
    if (query.year) where.year = parseInt(query.year);

    const [runs, total] = await Promise.all([
      db.payroll_runs.findMany({
        where,
        orderBy: [{ year: 'desc' }, { month: 'desc' }],
        take: limit,
        ...(query.cursor ? { cursor: { id: query.cursor }, skip: 1 } : {}),
      }),
      db.payroll_runs.count({ where }),
    ]);

    return { data: runs, cursor: runs.length > 0 ? runs[runs.length - 1].id : null, hasMore: runs.length === limit, total };
  },

  createRun: async (db, companyId, month, year) => {
    const existing = await db.payroll_runs.findFirst({
      where: { company_id: companyId, month, year },
    });
    if (existing) throw new Error('ALREADY_EXISTS');

    return db.payroll_runs.create({
      data: { company_id: companyId, month, year, status: 'draft' },
    });
  },

  getRun: async (db, runId, companyId) => {
    const run = await db.payroll_runs.findFirst({
      where: { id: runId, company_id: companyId },
    });
    if (!run) throw new Error('NOT_FOUND');
    return run;
  },

  processRun: async (db, runId, companyId, processedBy) => {
    return db.$transaction(async (tx) => {
      const run = await tx.payroll_runs.findFirst({
        where: { id: runId, company_id: companyId },
      });
      if (!run) throw new Error('NOT_FOUND');
      if (run.status === 'locked') throw new Error('ALREADY_LOCKED');
      if (run.status !== 'draft') throw new Error('ALREADY_PROCESSED');

      const claimed = await tx.payroll_runs.updateMany({
        where: { id: runId, company_id: companyId, status: 'draft' },
        data: { status: 'processing' },
      });
      if (claimed.count !== 1) throw new Error('ALREADY_PROCESSED');

      const { month, year } = run;
      const daysInMonth = new Date(year, month, 0).getDate();
      const startDate = new Date(year, month - 1, 1);
      const endDate = new Date(year, month - 1, daysInMonth, 23, 59, 59, 999);

      const employees = await tx.employees.findMany({
        where: {
          company_id: companyId,
          status: { in: ['active', 'probation', 'notice'] },
          deleted_at: null,
        },
        include: {
          salaries: {
            where: {
              effective_from: { lte: endDate },
              OR: [
                { effective_to: null },
                { effective_to: { gt: startDate } },
              ],
            },
            orderBy: { effective_from: 'desc' },
            take: 1,
          },
        },
      });

      const workingDays = await payrollService._getWorkingDays(tx, companyId, month, year, daysInMonth);

      const attendanceRecs = await tx.attendance.findMany({
        where: {
          date: { gte: startDate, lte: endDate },
          employee: { company_id: companyId },
        },
        select: { employee_id: true, status: true, overtime_hours: true },
      });

      const attMap = {};
      for (const record of attendanceRecs) {
        if (!attMap[record.employee_id]) {
          attMap[record.employee_id] = { present: 0, absent: 0, onLeave: 0, otHours: 0 };
        }
        const attendance = attMap[record.employee_id];
        if (record.status === 'present') attendance.present++;
        else if (record.status === 'absent') attendance.absent++;
        else if (record.status === 'half_day') attendance.present += 0.5;
        else if (record.status === 'on_leave') {
          attendance.onLeave++;
          attendance.present++;
        }
        attendance.otHours += record.overtime_hours || 0;
      }

      const companyEmpIds = employees.map((employee) => employee.id);
      const encashments = companyEmpIds.length > 0
        ? await tx.leave_encashments.findMany({
            where: {
              employee_id: { in: companyEmpIds },
              status: 'approved',
              add_to_payroll: true,
              payslip_id: null,
            },
          })
        : [];

      const encashMap = {};
      for (const encashment of encashments) {
        encashMap[encashment.employee_id] =
          (encashMap[encashment.employee_id] || 0) + encashment.total_amount;
      }

      const bonuses = await tx.payroll_bonuses.findMany({
        where: { payroll_run_id: runId },
      });
      const bonusMap = {};
      for (const bonus of bonuses) {
        bonusMap[bonus.employee_id] = (bonusMap[bonus.employee_id] || 0) + bonus.amount;
      }

      let totalGross = 0;
      let totalDeductions = 0;
      let totalNet = 0;
      const payslips = [];

      for (const employee of employees) {
        const salary = employee.salaries[0];
        if (!salary) continue;

        const attendance = attMap[employee.id] || {
          present: workingDays, absent: 0, onLeave: 0, otHours: 0,
        };
        const lopDays = Math.max(0, attendance.absent);
        const paidDays = Math.max(0, workingDays - lopDays);
        const ratio = workingDays > 0 ? paidDays / workingDays : 1;

        const basic = Math.round(salary.basic * ratio);
        const hra = Math.round(salary.hra * ratio);
        const da = Math.round((salary.da || 0) * ratio);
        const ta = Math.round((salary.ta || 0) * ratio);
        const special = Math.round((salary.special_allowance || 0) * ratio);
        const gross = basic + hra + da + ta + special;

        const pfEmployee = payrollService._calcPF(basic, salary.pf_employee);
        const pfEmployer = payrollService._calcPF(basic, salary.pf_employer);
        const esiEmployee = payrollService._calcESI(gross, salary.esi_employee);
        const esiEmployer = payrollService._calcESI(gross, salary.esi_employer);
        const pt = salary.pt_monthly || 0;
        const tds = salary.tds_monthly || 0;

        const otherEarnings = (encashMap[employee.id] || 0) + (bonusMap[employee.id] || 0);
        const otherDeductions = 0;
        const totalDeduct = pfEmployee + esiEmployee + pt + tds + otherDeductions;
        const netSalary = Math.max(0, gross + otherEarnings - totalDeduct);

        payslips.push({
          payroll_run_id: runId,
          employee_id: employee.id,
          month,
          year,
          working_days: workingDays,
          present_days: attendance.present,
          lop_days: lopDays,
          paid_days: paidDays,
          gross,
          basic,
          hra,
          da,
          ta,
          special_allowance: special,
          other_earnings: otherEarnings,
          pf_employee: pfEmployee,
          pf_employer: pfEmployer,
          esi_employee: esiEmployee,
          esi_employer: esiEmployer,
          pt,
          tds,
          lwf_employee: 0,
          lwf_employer: 0,
          other_deductions: otherDeductions,
          total_deductions: totalDeduct,
          net_salary: netSalary,
          is_published: false,
        });

        totalGross += gross + otherEarnings;
        totalDeductions += totalDeduct;
        totalNet += netSalary;
      }

      await tx.payslips.deleteMany({ where: { payroll_run_id: runId, employee: { company_id: companyId } } });
      if (payslips.length > 0) {
        await tx.payslips.createMany({ data: payslips });
      }

      const updatedRun = await tx.payroll_runs.update({
        where: { id: runId, company_id: companyId },
        data: {
          total_employees: payslips.length,
          total_gross: totalGross,
          total_deductions: totalDeductions,
          total_net: totalNet,
          status: 'processed',
          processed_at: new Date(),
          processed_by: processedBy,
        },
      });

      if (encashments.length > 0) {
        const generatedPayslips = await tx.payslips.findMany({
          where: { payroll_run_id: runId, employee_id: { in: companyEmpIds } },
          select: { id: true, employee_id: true },
        });
        const payslipByEmployee = new Map(generatedPayslips.map((payslip) => [payslip.employee_id, payslip.id]));
        for (const encashment of encashments) {
          const payslipId = payslipByEmployee.get(encashment.employee_id);
          // Do not mark an encashment paid when its employee has no generated payslip.
          if (!payslipId) continue;
          await tx.leave_encashments.updateMany({
            where: {
              id: encashment.id,
              employee_id: encashment.employee_id,
              status: 'approved',
              payslip_id: null,
            },
            data: { status: 'paid', payslip_id: payslipId },
          });
        }
      }

      return { run: updatedRun, payslipCount: payslips.length };
    }, { isolationLevel: 'Serializable' });
  },

  lockRun: async (db, runId, companyId, lockedBy) => {
    const run = await db.payroll_runs.findFirst({ where: { id: runId, company_id: companyId } });
    if (!run) throw new Error('NOT_FOUND');
    if (run.status !== 'processed') throw new Error('NOT_PROCESSED');
    return db.payroll_runs.update({
      where: { id: runId },
      data:  { status: 'locked', locked_at: new Date(), locked_by: lockedBy },
    });
  },

  publishRun: async (db, runId, companyId) => {
    const publishedPayslips = await db.$transaction(async (tx) => {
      const run = await tx.payroll_runs.findFirst({ where: { id: runId, company_id: companyId } });
      if (!run) throw new Error('NOT_FOUND');
      if (run.status !== 'locked') throw new Error('NOT_LOCKED');

      await tx.payslips.updateMany({
        where: { payroll_run_id: runId, employee: { company_id: companyId } },
        data: { is_published: true },
      });

      const payslips = await tx.payslips.findMany({
        where: { payroll_run_id: runId, employee: { company_id: companyId } },
        include: {
          employee: {
            select: { id: true, first_name: true, last_name: true, work_email: true, personal_email: true },
          },
        },
      });

      if (payslips.length) {
        await tx.payroll_publication_deliveries.createMany({
          data: payslips.map((payslip) => {
            const recipient = payslip.employee?.work_email || payslip.employee?.personal_email || null;
            return {
              company_id: companyId,
              payroll_run_id: runId,
              payslip_id: payslip.id,
              recipient_email: recipient,
              status: recipient ? 'pending' : 'skipped',
              last_error: recipient ? null : 'NO_EMPLOYEE_EMAIL',
            };
          }),
          skipDuplicates: true,
        });

        for (const payslip of payslips) {
          const recipient = payslip.employee?.work_email || payslip.employee?.personal_email || null;
          if (!recipient) {
            await tx.payroll_publication_deliveries.updateMany({
              where: { company_id: companyId, payslip_id: payslip.id, status: { in: ['pending', 'failed', 'skipped'] } },
              data: { status: 'skipped', recipient_email: null, last_error: 'NO_EMPLOYEE_EMAIL' },
            });
          } else {
            // A previously skipped row becomes eligible if an email address is later added.
            await tx.payroll_publication_deliveries.updateMany({
              where: { company_id: companyId, payslip_id: payslip.id, status: 'skipped' },
              data: { status: 'pending', recipient_email: recipient, last_error: null },
            });
            await tx.payroll_publication_deliveries.updateMany({
              where: { company_id: companyId, payslip_id: payslip.id, status: { in: ['pending', 'failed'] } },
              data: { recipient_email: recipient },
            });
          }
        }
      }

      return { run, payslips };
    }, { isolationLevel: 'Serializable' });

    const summary = { sent: 0, failed: 0, skipped: 0, alreadySent: 0, inProgress: 0 };
    for (const payslip of publishedPayslips.payslips) {
      const recipient = payslip.employee?.work_email || payslip.employee?.personal_email;
      if (!recipient) {
        summary.skipped += 1;
        continue;
      }

      const delivery = await db.payroll_publication_deliveries.findFirst({
        where: { company_id: companyId, payroll_run_id: runId, payslip_id: payslip.id },
      });
      if (!delivery) {
        summary.failed += 1;
        logger.error('[Payroll/PublishRun] Delivery ledger row missing', { runId, payslipId: payslip.id });
        continue;
      }
      if (delivery.status === 'sent') {
        summary.alreadySent += 1;
        continue;
      }

      const claimToken = randomUUID();
      const now = new Date();
      const claim = await db.payroll_publication_deliveries.updateMany({
        where: {
          id: delivery.id,
          company_id: companyId,
          OR: [
            { status: { in: ['pending', 'failed'] } },
            { status: 'sending', locked_until: { lt: now } },
          ],
        },
        data: {
          status: 'sending',
          claim_token: claimToken,
          locked_until: new Date(now.getTime() + 5 * 60 * 1000),
          attempt_count: { increment: 1 },
          last_error: null,
        },
      });
      if (claim.count !== 1) {
        summary.inProgress += 1;
        continue;
      }

      const name = `${payslip.employee.first_name || ''} ${payslip.employee.last_name || ''}`.trim() || recipient;
      try {
        const result = await emailService.sendPayslip(db, companyId, {
          email: recipient,
          name,
          month: publishedPayslips.run.month,
          year: publishedPayslips.run.year,
          netSalary: payslip.net_salary,
        });
        if (result?.success !== true) {
          const reason = result?.reason || 'EMAIL_NOT_SENT';
          await db.payroll_publication_deliveries.updateMany({
            where: { id: delivery.id, status: 'sending', claim_token: claimToken },
            data: { status: 'failed', locked_until: null, claim_token: null, last_error: reason },
          });
          summary.failed += 1;
          continue;
        }
        await db.payroll_publication_deliveries.updateMany({
          where: { id: delivery.id, status: 'sending', claim_token: claimToken },
          data: { status: 'sent', sent_at: new Date(), locked_until: null, claim_token: null, last_error: null },
        });
        summary.sent += 1;
      } catch (error) {
        await db.payroll_publication_deliveries.updateMany({
          where: { id: delivery.id, status: 'sending', claim_token: claimToken },
          data: {
            status: 'failed',
            locked_until: null,
            claim_token: null,
            last_error: String(error?.message || error).slice(0, 1000),
          },
        });
        logger.error('[Payroll/PublishRun] Payslip email failed', {
          runId,
          payslipId: payslip.id,
          error: error?.message || error,
        });
        summary.failed += 1;
      }
    }

    return { published: true, delivery: summary };
  },

  deleteRun: async (db, runId, companyId) => {
    const run = await db.payroll_runs.findFirst({ where: { id: runId, company_id: companyId } });
    if (!run) throw new Error('NOT_FOUND');
    if (run.status === 'locked') throw new Error('CANNOT_DELETE_LOCKED');
    await db.payslips.deleteMany({ where: { payroll_run_id: runId, employee: { company_id: companyId } } });
    await db.payroll_bonuses.deleteMany({ where: { payroll_run_id: runId } });
    await db.payroll_runs.delete({ where: { id: runId } });
    return { deleted: true };
  },

  listPayslips: async (db, runId, companyId, query = {}) => {
    const run = await db.payroll_runs.findFirst({ where: { id: runId, company_id: companyId } });
    if (!run) throw new Error('NOT_FOUND');

    const limit = Math.min(parseInt(query.limit) || 50, 200);
    const payslips = await db.payslips.findMany({
      where: { payroll_run_id: runId, employee: { company_id: companyId } },
      include: {
        employee: {
          select: {
            id: true, first_name: true, last_name: true, employee_code: true,
            department:  { select: { name: true } },
            designation: { select: { name: true } },
            bank_accounts: {
              where:  { is_primary: true, deleted_at: null },
              select: { bank_name: true, ifsc_code: true, account_number: true },
              take:   1,
            },
          },
        },
      },
      orderBy: { employee: { employee_code: 'asc' } },
      take: limit,
      ...(query.cursor ? { cursor: { id: query.cursor }, skip: 1 } : {}),
    });

    let filtered = payslips;
    if (query.search) {
      const s = query.search.toLowerCase();
      filtered = payslips.filter(p =>
        p.employee.first_name.toLowerCase().includes(s) ||
        p.employee.last_name.toLowerCase().includes(s)  ||
        p.employee.employee_code.toLowerCase().includes(s)
      );
    }

    return { data: filtered, run, cursor: filtered.at(-1)?.id || null, hasMore: payslips.length === limit };
  },

  getPayslip: async (db, runId, empId, companyId) => {
    const run = await db.payroll_runs.findFirst({ where: { id: runId, company_id: companyId } });
    if (!run) throw new Error('NOT_FOUND');
    const payslip = await db.payslips.findFirst({
      where: { payroll_run_id: runId, employee_id: empId, employee: { company_id: companyId } },
      include: {
        payroll_run: true,
        employee: {
          select: {
            id: true, first_name: true, last_name: true, employee_code: true,
            department:    { select: { name: true } },
            designation:   { select: { name: true } },
            uan_number: true, esi_ip_number: true,
            bank_accounts: { where: { is_primary: true, deleted_at: null }, take: 1 },
          },
        },
      },
    });
    if (!payslip) throw new Error('NOT_FOUND');
    return payslip;
  },

  updatePayslip: async (db, runId, empId, data, companyId) => {
    return db.$transaction(async (tx) => {
      const run = await tx.payroll_runs.findFirst({ where: { id: runId, company_id: companyId } });
      if (!run) throw new Error('NOT_FOUND');
      if (run.status === 'locked') throw new Error('RUN_LOCKED');

      const payslip = await tx.payslips.findFirst({
        where: { payroll_run_id: runId, employee_id: empId, employee: { company_id: companyId } },
      });
      if (!payslip) throw new Error('NOT_FOUND');

      const amountFields = ['other_earnings', 'other_deductions', 'tds'];
      const updateData = {};
      for (const key of amountFields) {
        if (data[key] === undefined) continue;
        const value = Number(data[key]);
        if (!Number.isSafeInteger(value) || value < 0) throw new Error('INVALID_PAYSLIP_AMOUNT');
        updateData[key] = value;
      }

      let lopDays = payslip.lop_days;
      if (data.lop_days !== undefined) {
        lopDays = Number(data.lop_days);
        if (!Number.isFinite(lopDays) || lopDays < 0 || lopDays > payslip.working_days
          || Math.round(lopDays * 100) !== lopDays * 100) {
          throw new Error('INVALID_LOP_DAYS');
        }
      }

      const startDate = new Date(run.year, run.month - 1, 1);
      const endDate = new Date(run.year, run.month - 1, new Date(run.year, run.month, 0).getDate(), 23, 59, 59, 999);
      const salary = await tx.employee_salaries.findFirst({
        where: {
          employee_id: empId,
          effective_from: { lte: endDate },
          OR: [{ effective_to: null }, { effective_to: { gt: startDate } }],
          salary_structure: { company_id: companyId, deleted_at: null },
        },
        orderBy: { effective_from: 'desc' },
      });
      if (!salary) throw new Error('SALARY_NOT_FOUND');

      const paidDays = Math.max(0, payslip.working_days - lopDays);
      const ratio = payslip.working_days > 0 ? paidDays / payslip.working_days : 1;
      const basic = Math.round(salary.basic * ratio);
      const hra = Math.round(salary.hra * ratio);
      const da = Math.round((salary.da || 0) * ratio);
      const ta = Math.round((salary.ta || 0) * ratio);
      const special = Math.round((salary.special_allowance || 0) * ratio);
      const gross = basic + hra + da + ta + special;
      const pfEmployee = payrollService._calcPF(basic, salary.pf_employee);
      const pfEmployer = payrollService._calcPF(basic, salary.pf_employer);
      const esiEmployee = payrollService._calcESI(gross, salary.esi_employee);
      const esiEmployer = payrollService._calcESI(gross, salary.esi_employer);
      const pt = salary.pt_monthly || 0;
      const tds = updateData.tds ?? payslip.tds;
      const otherEarnings = updateData.other_earnings ?? payslip.other_earnings;
      const otherDeductions = updateData.other_deductions ?? payslip.other_deductions;
      const totalDeductions = pfEmployee + esiEmployee + pt + tds + otherDeductions;
      const netSalary = Math.max(0, gross + otherEarnings - totalDeductions);

      const updatedPayslip = await tx.payslips.update({
        where: { id: payslip.id },
        data: {
          ...updateData,
          lop_days: lopDays,
          paid_days: paidDays,
          basic, hra, da, ta,
          special_allowance: special,
          gross,
          pf_employee: pfEmployee,
          pf_employer: pfEmployer,
          esi_employee: esiEmployee,
          esi_employer: esiEmployer,
          pt,
          total_deductions: totalDeductions,
          net_salary: netSalary,
        },
      });

      const allPayslips = await tx.payslips.findMany({
        where: { payroll_run_id: runId, employee: { company_id: companyId } },
        select: { gross: true, other_earnings: true, total_deductions: true, net_salary: true },
      });
      await tx.payroll_runs.update({
        where: { id: runId, company_id: companyId },
        data: {
          total_employees: allPayslips.length,
          total_gross: allPayslips.reduce((sum, row) => sum + row.gross + row.other_earnings, 0),
          total_deductions: allPayslips.reduce((sum, row) => sum + row.total_deductions, 0),
          total_net: allPayslips.reduce((sum, row) => sum + row.net_salary, 0),
        },
      });
      return updatedPayslip;
    }, { isolationLevel: 'Serializable' });
  },

  addBonus: async (db, runId, companyId, data) => {
    const run = await db.payroll_runs.findFirst({ where: { id: runId, company_id: companyId } });
    if (!run) throw new Error('NOT_FOUND');
    if (run.status === 'locked') throw new Error('RUN_LOCKED');
    const employee = await db.employees.findFirst({
      where: { id: data.employee_id, company_id: companyId, deleted_at: null },
      select: { id: true },
    });
    if (!employee) throw new Error('NOT_FOUND');
    return db.payroll_bonuses.create({
      data: {
        payroll_run_id: runId,
        employee_id:    data.employee_id,
        bonus_type:     data.bonus_type || 'adhoc',
        amount:         parseInt(data.amount),
        taxable:        data.taxable !== false,
        notes:          data.notes || null,
        created_by:     data.created_by || null,
      },
    });
  },

  removeBonus: async (db, bonusId, runId, companyId) => {
    const run = await db.payroll_runs.findFirst({ where: { id: runId, company_id: companyId } });
    if (!run) throw new Error('NOT_FOUND');
    if (run.status === 'locked') throw new Error('RUN_LOCKED');
    const bonus = await db.payroll_bonuses.findFirst({
      where: { id: bonusId, payroll_run_id: runId },
    });
    if (!bonus) throw new Error('NOT_FOUND');
    const employee = await db.employees.findFirst({
      where: { id: bonus.employee_id, company_id: companyId, deleted_at: null },
      select: { id: true },
    });
    if (!employee) throw new Error('NOT_FOUND');
    await db.payroll_bonuses.delete({ where: { id: bonus.id } });
    return { deleted: true };
  },

  listSalaryStructures: async (db, companyId) => {
    const structures = await db.salary_structures.findMany({
      where:   { company_id: companyId, deleted_at: null },
      orderBy: { created_at: 'desc' },
    });
    return structures.map(s => ({ ...s, components: payrollService._parseJSON(s.components, []) }));
  },

  createSalaryStructure: async (db, companyId, data) => {
    if (!data.name) throw new Error('NAME_REQUIRED');
    return db.salary_structures.create({
      data: { company_id: companyId, name: data.name, components: JSON.stringify(data.components || []) },
    });
  },

  updateSalaryStructure: async (db, id, companyId, data) => {
    const s = await db.salary_structures.findFirst({ where: { id, company_id: companyId, deleted_at: null } });
    if (!s) throw new Error('NOT_FOUND');
    return db.salary_structures.update({
      where: { id },
      data: {
        name:       data.name       || s.name,
        components: data.components ? JSON.stringify(data.components) : s.components,
      },
    });
  },

  deleteSalaryStructure: async (db, id, companyId) => {
    const s = await db.salary_structures.findFirst({ where: { id, company_id: companyId, deleted_at: null } });
    if (!s) throw new Error('NOT_FOUND');
    return db.salary_structures.update({ where: { id }, data: { deleted_at: new Date() } });
  },

  getEmployeeSalary: async (db, empId, companyId) => {
    const emp = await db.employees.findFirst({
      where: { id: empId, company_id: companyId, deleted_at: null },
      select: { id: true },
    });
    if (!emp) throw new Error('NOT_FOUND');

    const current = await db.employee_salaries.findFirst({
      where: { employee_id: empId, effective_to: null },
      orderBy: { effective_from: 'desc' },
    });
    const currentStructure = current
      ? await db.salary_structures.findFirst({
          where: {
            id: current.salary_structure_id,
            company_id: companyId,
            deleted_at: null,
          },
        })
      : null;
    const history = await db.employee_salaries.findMany({
      where: { employee_id: empId, effective_to: { not: null } },
      orderBy: { effective_from: 'desc' },
      take: 5,
    });
    return {
      current: current ? { ...current, salary_structure: currentStructure } : null,
      history,
    };
  },

  setEmployeeSalary: async (db, companyId, data) => {
    return db.$transaction(async (tx) => {
      const emp = await tx.employees.findFirst({
        where: { id: data.employee_id, company_id: companyId, deleted_at: null },
        select: { id: true },
      });
      if (!emp) throw new Error('EMPLOYEE_NOT_FOUND');

      const salaryStructure = await tx.salary_structures.findFirst({
        where: {
          id: data.salary_structure_id,
          company_id: companyId,
          deleted_at: null,
        },
        select: { id: true },
      });
      if (!salaryStructure) throw new Error('SALARY_STRUCTURE_NOT_FOUND');

      await tx.employee_salaries.updateMany({
        where: { employee_id: data.employee_id, effective_to: null },
        data: { effective_to: new Date(data.effective_from) },
      });

      return tx.employee_salaries.create({
        data: {
          employee_id: data.employee_id,
          salary_structure_id: salaryStructure.id,
          ctc_annual: parseInt(data.ctc_annual),
          basic: parseInt(data.basic),
          hra: parseInt(data.hra),
          da: parseInt(data.da || 0),
          ta: parseInt(data.ta || 0),
          special_allowance: parseInt(data.special_allowance || 0),
          gross_monthly: parseInt(data.gross_monthly),
          pf_employee: parseInt(data.pf_employee || 0),
          pf_employer: parseInt(data.pf_employer || 0),
          esi_employee: parseInt(data.esi_employee || 0),
          esi_employer: parseInt(data.esi_employer || 0),
          pt_monthly: parseInt(data.pt_monthly || 0),
          tds_monthly: parseInt(data.tds_monthly || 0),
          net_monthly: parseInt(data.net_monthly),
          effective_from: new Date(data.effective_from),
          effective_to: null,
        },
      });
    }, { isolationLevel: 'Serializable' });
  },

  monthlyReport: async (db, companyId, month, year) => {
    const run = await db.payroll_runs.findFirst({
      where: { company_id: companyId, month: parseInt(month), year: parseInt(year) },
    });
    if (!run) throw new Error('NOT_FOUND');

    const payslips = await db.payslips.findMany({
      where:   { payroll_run_id: run.id, employee: { company_id: companyId } },
      include: {
        employee: { select: { first_name: true, last_name: true, employee_code: true, department: { select: { name: true } } } },
      },
      orderBy: { employee: { employee_code: 'asc' } },
    });

    return { run, payslips };
  },

  bankTransferReport: async (db, companyId, month, year) => {
    const run = await db.payroll_runs.findFirst({
      where: { company_id: companyId, month: parseInt(month), year: parseInt(year) },
    });
    if (!run) throw new Error('NOT_FOUND');

    const payslips = await db.payslips.findMany({
      where:   { payroll_run_id: run.id, employee: { company_id: companyId } },
      include: {
        employee: {
          select: {
            first_name: true, last_name: true, employee_code: true,
            bank_accounts: { where: { is_primary: true, deleted_at: null }, select: { bank_name: true, ifsc_code: true, account_number: true }, take: 1 },
          },
        },
      },
    });

    return { run, payslips };
  },

  pfStatement: async (db, companyId, month, year) => {
    const run = await db.payroll_runs.findFirst({
      where: { company_id: companyId, month: parseInt(month), year: parseInt(year) },
    });
    if (!run) throw new Error('NOT_FOUND');

    const payslips = await db.payslips.findMany({
      where:   { payroll_run_id: run.id, pf_employee: { gt: 0 }, employee: { company_id: companyId } },
      include: {
        employee: {
          select: { first_name: true, last_name: true, employee_code: true, uan_number: true },
        },
      },
    });

    return {
      run,
      payslips,
      totalEmployee: payslips.reduce((s, p) => s + p.pf_employee, 0),
      totalEmployer: payslips.reduce((s, p) => s + p.pf_employer, 0),
    };
  },

  esiStatement: async (db, companyId, month, year) => {
    const run = await db.payroll_runs.findFirst({
      where: { company_id: companyId, month: parseInt(month), year: parseInt(year) },
    });
    if (!run) throw new Error('NOT_FOUND');

    const payslips = await db.payslips.findMany({
      where:   { payroll_run_id: run.id, esi_employee: { gt: 0 }, employee: { company_id: companyId } },
      include: {
        employee: {
          select: { first_name: true, last_name: true, employee_code: true, esi_ip_number: true },
        },
      },
    });

    return {
      run,
      payslips,
      totalEmployee: payslips.reduce((s, p) => s + p.esi_employee, 0),
      totalEmployer: payslips.reduce((s, p) => s + p.esi_employer, 0),
    };
  },

  _getWorkingDays: async (db, companyId, month, year, daysInMonth) => {
    const startDate = new Date(year, month - 1, 1);
    const endDate   = new Date(year, month - 1, daysInMonth);

    const holidays = await db.holidays.findMany({
      where: { company_id: companyId, date: { gte: startDate, lte: endDate }, deleted_at: null },
    });
    const holidayDates = new Set(holidays.map(h => h.date.toISOString().slice(0, 10)));

    let workingDays = 0;
    for (let d = 1; d <= daysInMonth; d++) {
      const date  = new Date(year, month - 1, d);
      const dow   = date.getDay();
      const dateStr = date.toISOString().slice(0, 10);
      if (dow !== 0 && dow !== 6 && !holidayDates.has(dateStr)) workingDays++;
    }
    return workingDays || 26;
  },

  _calcPF: (basic, override) => {
    if (override != null) return override;
    const pfWage = Math.min(basic, 1500000); 
    return Math.round(pfWage * 0.12);
  },

  _calcESI: (gross, override) => {
    if (override != null) return override;
    if (gross > 2100000) return 0; 
    return Math.round(gross * 0.0075);
  },

  _parseJSON: (val, fallback) => {
    if (!val) return fallback;
    try { return JSON.parse(val); } catch { return fallback; }
  },
};

module.exports = payrollService;

