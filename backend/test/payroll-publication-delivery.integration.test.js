'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const TENANT_DB_URL = process.env.PAYROLL_TEST_TENANT_DATABASE_URL;

test('payroll publication delivery ledger retries failures and claims concurrent sends once', {
  skip: !TENANT_DB_URL && 'PAYROLL_TEST_TENANT_DATABASE_URL not configured',
}, async (t) => {
  const { PrismaClient } = require('@prisma/client');
  const db = new PrismaClient({ datasources: { db: { url: TENANT_DB_URL } } });
  const payrollService = require('../modules/payroll/payroll.service');
  const complianceService = require('../modules/compliance/compliance.service');
  const emailService = require('../shared/utils/emailService');
  const originalSendPayslip = emailService.sendPayslip;
  const companies = [];
  const employees = [];
  const salaryStructures = [];
  const salaryIds = [];
  const runIds = [];

  t.after(async () => {
    emailService.sendPayslip = originalSendPayslip;
    if (companies.length) {
      await db.payroll_publication_deliveries.deleteMany({ where: { company_id: { in: companies } } }).catch(() => {});
      await db.payslips.deleteMany({ where: { payroll_run_id: { in: runIds } } }).catch(() => {});
      await db.payroll_runs.deleteMany({ where: { id: { in: runIds } } }).catch(() => {});
      await db.employee_salaries.deleteMany({ where: { id: { in: salaryIds } } }).catch(() => {});
      await db.employees.deleteMany({ where: { id: { in: employees } } }).catch(() => {});
      await db.salary_structures.deleteMany({ where: { id: { in: salaryStructures } } }).catch(() => {});
      await db.companies.deleteMany({ where: { id: { in: companies } } }).catch(() => {});
    }
    await db.$disconnect();
  });

  const company = await db.companies.create({ data: { name: `Payroll Delivery ${Date.now()}` } });
  const foreignCompany = await db.companies.create({ data: { name: `Payroll Delivery Foreign ${Date.now()}` } });
  companies.push(company.id, foreignCompany.id);
  const foreignEmployee = await db.employees.create({
    data: {
      company_id: foreignCompany.id,
      employee_code: 'PD-FOREIGN-001',
      first_name: 'Foreign',
      last_name: 'Recipient',
      status: 'active',
      work_email: 'foreign.recipient@example.test',
    },
  });
  employees.push(foreignEmployee.id);
  const structure = await db.salary_structures.create({
    data: {
      company_id: company.id,
      name: 'Delivery Test',
      components: JSON.stringify([
        { code: 'basic', value: 40 },
        { code: 'hra', value: 50 },
        { code: 'da', value: 10000 },
        { code: 'ta', value: 5000 },
        { code: 'overtime', value: 1.5 },
      ]),
    },
  });
  salaryStructures.push(structure.id);
  const createdEmployees = [];
  for (const [code, firstName, email] of [
    ['PD-001', 'Asha', 'asha.delivery@example.test'],
    ['PD-002', 'Bhavesh', 'bhavesh.delivery@example.test'],
  ]) {
    const employee = await db.employees.create({
      data: { company_id: company.id, employee_code: code, first_name: firstName, last_name: 'Test', status: 'active', work_email: email },
    });
    employees.push(employee.id);
    createdEmployees.push(employee);
    const salary = await db.employee_salaries.create({
      data: {
        employee_id: employee.id,
        salary_structure_id: structure.id,
        ctc_annual: 3600000,
        basic: 1500000,
        hra: 750000,
        gross_monthly: 2250000,
        net_monthly: 2250000,
        effective_from: new Date('2028-01-01T00:00:00.000Z'),
      },
    });
    salaryIds.push(salary.id);
  }

  const createLockedRun = async (month) => {
    const run = await payrollService.createRun(db, company.id, month, 2028);
    runIds.push(run.id);
    await payrollService.processRun(db, run.id, company.id, 'delivery-test');
    await payrollService.lockRun(db, run.id, company.id, 'delivery-test');
    return run;
  };

  await t.test('transient failure is retried without resending already-sent payslips', async () => {
    const run = await createLockedRun(7);
    await assert.rejects(
      payrollService.retryPublicationDeliveries(db, run.id, company.id),
      /RUN_NOT_PUBLISHED/
    );
    let failAshaOnce = true;
    let sendCalls = 0;
    emailService.sendPayslip = async (_db, _companyId, args) => {
      sendCalls += 1;
      if (args.email === 'asha.delivery@example.test' && failAshaOnce) {
        failAshaOnce = false;
        return { success: false, message: 'temporary SMTP outage' };
      }
      return { success: true, messageId: `accepted-${args.email}` };
    };

    const first = await payrollService.publishRun(db, run.id, company.id);
    assert.equal(first.published, true);
    assert.equal(first.delivery.failed, 1);
    assert.equal(first.delivery.sent, 1);
    const publishedRun = await db.payroll_runs.findFirst({ where: { id: run.id, company_id: company.id } });
    assert.equal(publishedRun.status, 'published');
    const duplicatePublish = await payrollService.publishRun(db, run.id, company.id);
    assert.equal(duplicatePublish.alreadyPublished, true);
    assert.equal(duplicatePublish.emailsAttempted, 0);

    const second = await payrollService.retryPublicationDeliveries(db, run.id, company.id);
    assert.equal(second.delivery.sent, 1);
    assert.equal(second.delivery.alreadySent, 1);
    assert.equal(second.delivery.failed, 0);

    const third = await payrollService.retryPublicationDeliveries(db, run.id, company.id);
    assert.equal(third.delivery.sent, 0);
    assert.equal(third.delivery.alreadySent, 2);
    assert.equal(sendCalls, 3);

    const ledger = await db.payroll_publication_deliveries.findMany({
      where: { company_id: company.id, payroll_run_id: run.id },
    });
    assert.equal(ledger.length, 2);
    assert.ok(ledger.every((row) => row.status === 'sent'));
    assert.equal(ledger.find((row) => row.recipient_email === 'asha.delivery@example.test').attempt_count, 2);
  });

  await t.test('publication ledger includes payslips for employees soft-deleted after payroll processing', async () => {
    const run = await createLockedRun(9);
    await db.employees.update({
      where: { id: employees[1] },
      data: { deleted_at: new Date() },
    });

    const result = await payrollService.publishRun(db, run.id, company.id);
    assert.equal(result.published, true);

    const payslips = await db.payslips.findMany({ where: { payroll_run_id: run.id } });
    const ledger = await db.payroll_publication_deliveries.findMany({
      where: { company_id: company.id, payroll_run_id: run.id },
    });
    assert.equal(ledger.length, payslips.length);
    assert.equal(ledger.length, 2, 'every payslip in the run must have a delivery ledger row');
    assert.ok(payslips.every((payslip) => ledger.some((row) => row.payslip_id === payslip.id)));
    // Restore the shared fixture before the next subtest creates its payroll run.
    await db.employees.update({ where: { id: employees[1] }, data: { deleted_at: null } });
  });

  await t.test('reports and publication exclude a foreign employee linked to a company-owned payroll run', async () => {
    const run = await createLockedRun(10);
    const foreignPayslip = await db.payslips.create({
      data: {
        payroll_run_id: run.id,
        employee_id: foreignEmployee.id,
        month: run.month,
        year: run.year,
        working_days: 30,
        present_days: 30,
        paid_days: 30,
        gross: 250000,
        basic: 100000,
        hra: 50000,
        total_deductions: 1000,
        net_salary: 249000,
        pf_employee: 1200,
        esi_employee: 300,
        pt: 500,
        tds: 700,
        lwf_employee: 800,
        lwf_employer: 900,
      },
    });

    const monthly = await payrollService.monthlyReport(db, company.id, run.month, run.year);
    const bank = await payrollService.bankTransferReport(db, company.id, run.month, run.year);
    const pf = await payrollService.pfStatement(db, company.id, run.month, run.year);
    const esi = await payrollService.esiStatement(db, company.id, run.month, run.year);
    const payslips = await payrollService.listPayslips(db, run.id, company.id);
    const compliancePf = await complianceService.pfSummary(db, company.id, run.month, run.year);
    const complianceEsi = await complianceService.esiSummary(db, company.id, run.month, run.year);
    const compliancePt = await complianceService.ptSummary(db, company.id, run.month, run.year);
    const complianceTds = await complianceService.tdsSummary(db, company.id, run.month, run.year);
    const complianceLwf = await complianceService.lwfSummary(db, company.id, run.month, run.year);
    const form16 = await complianceService.generateForm16(db, company.id, '2028-29');

    const employeeRows = [
      monthly.payslips,
      bank.payslips,
      pf.payslips,
      esi.payslips,
      payslips.data,
      compliancePf.employees,
      complianceEsi.employees,
      compliancePt.employees,
      complianceTds.employees,
      complianceLwf.employees,
    ];
    for (const rows of employeeRows) {
      assert.ok(rows.every((row) => row.employee_id !== foreignEmployee.id && row.employeeId !== foreignEmployee.id));
    }
    assert.ok(!form16.employees.some((employee) => employee.employeeCode === foreignEmployee.employee_code));
    await assert.rejects(
      payrollService.getPayslip(db, run.id, foreignEmployee.id, company.id),
      /NOT_FOUND/
    );

    const sentRecipients = [];
    const previousSender = emailService.sendPayslip;
    emailService.sendPayslip = async (_db, _companyId, args) => {
      sentRecipients.push(args.email);
      return { success: true, messageId: `owned-${args.email}` };
    };
    try {
      const published = await payrollService.publishRun(db, run.id, company.id);
      assert.equal(published.published, true);
    } finally {
      emailService.sendPayslip = previousSender;
    }

    assert.ok(!sentRecipients.includes('foreign.recipient@example.test'));
    const foreignAfter = await db.payslips.findUnique({ where: { id: foreignPayslip.id } });
    assert.equal(foreignAfter.is_published, false);
    const foreignDelivery = await db.payroll_publication_deliveries.findFirst({
      where: { company_id: company.id, payroll_run_id: run.id, payslip_id: foreignPayslip.id },
    });
    assert.equal(foreignDelivery, null);
    const ownedLedger = await db.payroll_publication_deliveries.findMany({
      where: { company_id: company.id, payroll_run_id: run.id },
    });
    assert.equal(ownedLedger.length, 2);
  });

  await t.test('concurrent publish calls claim each payslip delivery only once', async () => {
    const run = await createLockedRun(8);
    const sendsByRecipient = new Map();
    emailService.sendPayslip = async (_db, _companyId, args) => {
      sendsByRecipient.set(args.email, (sendsByRecipient.get(args.email) || 0) + 1);
      await new Promise((resolve) => setTimeout(resolve, 25));
      return { success: true, messageId: `concurrent-${args.email}` };
    };
    const results = await Promise.all([
      payrollService.publishRun(db, run.id, company.id),
      payrollService.publishRun(db, run.id, company.id),
    ]);
    assert.ok(results.every((result) => result.published));
    assert.equal(sendsByRecipient.get('asha.delivery@example.test'), 1);
    assert.equal(sendsByRecipient.get('bhavesh.delivery@example.test'), 1);
    const ledger = await db.payroll_publication_deliveries.findMany({
      where: { company_id: company.id, payroll_run_id: run.id },
    });
    assert.equal(ledger.length, 2);
    assert.ok(ledger.every((row) => row.status === 'sent'));
  });
});
