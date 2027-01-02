'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');

const databaseUrl = process.env.DEV_TENANT_DATABASE_URL;

test('Leave application, approval, rejection and cancellation transitions are atomic and single-winner in PostgreSQL', {
  skip: !databaseUrl && 'DEV_TENANT_DATABASE_URL is not configured',
}, async (t) => {
  const { PrismaClient } = require('@prisma/client');
  const db = new PrismaClient({ datasources: { db: { url: databaseUrl } } });
  const leaveService = require('../modules/leave/leave.service');
  const suffix = randomUUID().slice(0, 8);
  const company = await db.companies.create({ data: { name: `Leave Atomic ${suffix}` } });
  const employee = await db.employees.create({
    data: {
      company_id: company.id,
      employee_code: `LV-${suffix}`,
      first_name: 'Leave',
      last_name: 'Atomic',
      status: 'active',
    },
  });
  const leaveType = await db.leave_types.create({
    data: { company_id: company.id, name: 'Casual Leave', code: `CL${suffix}` },
  });
  const createEffectivePolicyVersion = (type) => db.leave_policy_versions.create({
    data: {
      leave_type_id: type.id,
      version_number: 1,
      effective_from: new Date('2026-12-30T00:00:00.000Z'),
      policy_snapshot: {
        name: type.name, code: type.code, is_paid: true,
        accrual_type: type.accrual_type || 'yearly', accrual_days: Number(type.accrual_days) || 0,
        min_days_per_app: 0.5, max_days_per_app: null,
        advance_notice_days: 0, allow_past_date: true,
        half_day_allowed: true, document_required: 'never',
        document_after_days: null, gender_specific: 'all',
        min_service_months: 0, is_active: true,
      },
    },
  });
  await createEffectivePolicyVersion(leaveType);
  await db.leave_balances.create({
    data: {
      company_id: company.id,
      employee_id: employee.id,
      leave_type_id: leaveType.id,
      year: 2027,
      opening: 10,
      accrued: 0,
      used: 0,
      pending: 0,
    },
  });

  t.after(async () => {
    await db.audit_logs.deleteMany({ where: { company_id: company.id } });
    await db.attendance.deleteMany({ where: { employee_id: employee.id } });
    await db.leave_applications.deleteMany({ where: { employee_id: employee.id } });
    await db.leave_balances.deleteMany({ where: { employee_id: employee.id } });
    await db.leave_policy_versions.deleteMany({ where: { leave_type: { company_id: company.id } } });
    await db.leave_types.deleteMany({ where: { company_id: company.id } });
    await db.employees.deleteMany({ where: { id: employee.id } });
    await db.companies.deleteMany({ where: { id: company.id } });
    await db.$disconnect();
  });

  const apply = (day, reason) => leaveService.apply(db, employee.id, company.id, {
    leaveTypeId: leaveType.id,
    fromDate: `2027-01-${String(day).padStart(2, '0')}`,
    toDate: `2027-01-${String(day).padStart(2, '0')}`,
    halfDay: false,
    reason,
  });

  await t.test('concurrent manual accrual is idempotent for each leave type and accrual period', async () => {
    const monthlyType = await db.leave_types.create({
      data: {
        company_id: company.id,
        name: 'Monthly Idempotent Accrual',
        code: `MI${suffix}`,
        accrual_type: 'monthly',
        accrual_days: 2,
        min_service_months: 0,
      },
    });
    await createEffectivePolicyVersion(monthlyType);
    const periodNow = new Date();
    periodNow.setMinutes(periodNow.getMinutes() + 330);
    const year = periodNow.getUTCFullYear();
    const month = periodNow.getUTCMonth() + 1;
    const periodKey = `${year}-${String(month).padStart(2, '0')}`;
    const outcomes = await Promise.all([
      leaveService.manualAccrue(db, company.id, 'accrual-operator-a'),
      leaveService.manualAccrue(db, company.id, 'accrual-operator-b'),
    ]);
    const balance = await db.leave_balances.findUnique({
      where: { employee_id_leave_type_id_year: { employee_id: employee.id, leave_type_id: monthlyType.id, year } },
    });
    const ledger = await db.audit_logs.findMany({
      where: {
        company_id: company.id, module: 'leave', action: 'manual_accrue',
        record_type: 'leave_type_period', record_id: `${monthlyType.id}:${periodKey}`,
      },
    });
    assert.equal(balance.accrued, 2, 'one monthly accrual is applied despite concurrent invocations');
    assert.equal(ledger.length, 1, 'one period ledger claim is committed');
    assert.ok(outcomes.some((result) => result.skipped > 0), 'the repeated invocation must skip already-accrued type/period rows');
  });

  await t.test('application creation and pending-balance reservation commit together', async () => {
    const application = await apply(5, 'Atomic apply');
    assert.equal(application.status, 'pending');

    // Prove the exact operational test database has the exclusion constraint
    // before diagnosing the service-level concurrent reservation behavior.
    const exclusion = await db.$queryRaw`
      SELECT count(*)::int AS count
      FROM pg_constraint
      WHERE conname = 'leave_applications_employee_active_dates_excl'
        AND conrelid = 'public.leave_applications'::regclass
    `;
    assert.equal(exclusion[0]?.count, 1, 'active leave overlap exclusion must exist on public.leave_applications');

    await assert.rejects(
      db.$executeRaw`
        INSERT INTO public.leave_applications
          (id, company_id, employee_id, leave_type_id, from_date, to_date, days, status, created_at, updated_at)
        VALUES
          (${randomUUID()}, ${company.id}, ${employee.id}, ${leaveType.id},
           TIMESTAMP '2027-01-05 00:00:00', TIMESTAMP '2027-01-05 00:00:00', 1, 'pending',
           CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
      `,
      (error) => {
        const postgresCode = error?.meta?.code || error?.cause?.code;
        return postgresCode === '23P01';
      },
      'database exclusion must reject a duplicate active date range with PostgreSQL exclusion_violation (23P01)'
    );

    const balance = await db.leave_balances.findUnique({
      where: { employee_id_leave_type_id_year: { employee_id: employee.id, leave_type_id: leaveType.id, year: 2027 } },
    });
    assert.equal(balance.pending, 1);
    const mutex = await db.employee_leave_locks.findUnique({ where: { employee_id: employee.id } });
    assert.equal(mutex.lock_version, 1);
    await assert.rejects(apply(5, 'Sequential overlap should be rejected'), /OVERLAPPING_LEAVE/);
  });

  await t.test('manual correction applies safe leave transitions, balance effects and audit trail atomically', async () => {
    const application = await apply(8, 'Corrected leave application');
    const approved = await leaveService.correctLeave(
      db, application.id, company.id, 'correction-operator', null, true,
      { status: 'approved', correctionReason: 'HR verified the original leave evidence.' },
    );
    assert.equal(approved.status, 'approved');

    const attendance = await db.attendance.findUnique({
      where: { employee_id_date: { employee_id: employee.id, date: new Date('2027-01-08T00:00:00.000Z') } },
    });
    assert.equal(attendance.status, 'on_leave');
    await assert.rejects(
      () => leaveService.correctLeave(
        db, application.id, company.id, 'correction-operator', null, true,
        { status: 'rejected', correctionReason: 'Invalid reversal attempt.' },
      ),
      { message: 'INVALID_CORRECTION_TRANSITION' },
    );

    const cancelled = await leaveService.correctLeave(
      db, application.id, company.id, 'correction-operator', null, true,
      { status: 'cancelled', correctionReason: 'HR reversed the approved leave after review.' },
    );
    assert.equal(cancelled.status, 'cancelled');
    assert.equal(await db.attendance.count({
      where: { employee_id: employee.id, date: new Date('2027-01-08T00:00:00.000Z') },
    }), 0);

    const auditRows = await db.audit_logs.findMany({
      where: { company_id: company.id, module: 'leave', action: 'correction', record_id: application.id },
      orderBy: { created_at: 'asc' },
    });
    assert.equal(auditRows.length, 2);
    assert.equal(JSON.parse(auditRows[0].old_values).status, 'pending');
    assert.equal(JSON.parse(auditRows[0].new_values).status, 'approved');
    assert.equal(JSON.parse(auditRows[0].new_values).correctionReason, 'HR verified the original leave evidence.');
    assert.equal(JSON.parse(auditRows[1].new_values).status, 'cancelled');
  });

  await t.test('concurrent overlapping applications reserve balance only once', async () => {
    const outcomes = await Promise.allSettled([
      apply(14, 'Concurrent application A'),
      apply(14, 'Concurrent application B'),
    ]);
    const applications = await db.leave_applications.findMany({
      where: { employee_id: employee.id, from_date: new Date('2027-01-14T00:00:00.000Z') },
    });
    const concurrentMutex = await db.employee_leave_locks.findUnique({ where: { employee_id: employee.id } });
    assert.equal(
      outcomes.filter((result) => result.status === 'fulfilled').length,
      1,
      `concurrent outcomes: ${outcomes.map((result) => result.status === 'fulfilled' ? 'fulfilled' : String(result.reason?.message || result.reason)).join(' | ')}; rows=${applications.length}; mutexVersion=${concurrentMutex?.lock_version}`
    );
    const balance = await db.leave_balances.findUnique({
      where: { employee_id_leave_type_id_year: { employee_id: employee.id, leave_type_id: leaveType.id, year: 2027 } },
    });
    assert.equal(applications.length, 1, `outcomes: ${outcomes.map((result) => result.status === 'fulfilled' ? 'fulfilled' : String(result.reason?.message || result.reason)).join(' | ')}`);
    // The Jan 5 application from the first subtest is still pending here;
    // this successful Jan 14 reservation adds one more pending day.
    assert.equal(balance.pending, 2);
    const mutex = await db.employee_leave_locks.findUnique({ where: { employee_id: employee.id } });
    // Jan 5, Jan 8 (later corrected/cancelled), and Jan 14 are three successful reservations.
    // The rejected duplicate attempts roll back their transaction and do not increment this counter.
    assert.equal(mutex.lock_version, 3, 'each successful application commits one mutex version increment');
    await leaveService.cancelLeave(db, applications[0].id, employee.id, company.id);
    const afterCancel = await db.leave_balances.findUnique({
      where: { employee_id_leave_type_id_year: { employee_id: employee.id, leave_type_id: leaveType.id, year: 2027 } },
    });
    assert.equal(afterCancel.pending, 1, 'cancelling the Jan 14 pending application releases its reservation');
  });

  await t.test('concurrent non-overlapping requests cannot over-reserve a one-day balance', async () => {
    const limitedType = await db.leave_types.create({
      data: { company_id: company.id, name: 'Limited Leave', code: `LL${suffix}` },
    });
    await createEffectivePolicyVersion(limitedType);
    await db.leave_balances.create({
      data: {
        company_id: company.id,
        employee_id: employee.id,
        leave_type_id: limitedType.id,
        year: 2027,
        opening: 1,
        accrued: 0,
        used: 0,
        pending: 0,
      },
    });
    const submit = (day) => leaveService.apply(db, employee.id, company.id, {
      leaveTypeId: limitedType.id,
      fromDate: `2027-01-${String(day).padStart(2, '0')}`,
      toDate: `2027-01-${String(day).padStart(2, '0')}`,
      halfDay: false,
      reason: 'Limited balance concurrency',
    });
    const outcomes = await Promise.allSettled([submit(15), submit(18)]);
    assert.equal(outcomes.filter((result) => result.status === 'fulfilled').length, 1);
    const applications = await db.leave_applications.findMany({
      where: { employee_id: employee.id, leave_type_id: limitedType.id },
    });
    const balance = await db.leave_balances.findUnique({
      where: { employee_id_leave_type_id_year: { employee_id: employee.id, leave_type_id: limitedType.id, year: 2027 } },
    });
    assert.equal(applications.length, 1);
    assert.equal(balance.pending, 1);
    await leaveService.cancelLeave(db, applications[0].id, employee.id, company.id);
    assert.equal((await db.leave_balances.findUnique({
      where: { employee_id_leave_type_id_year: { employee_id: employee.id, leave_type_id: limitedType.id, year: 2027 } },
    })).pending, 0);
  });

  await t.test('concurrent approval has one winner and credits attendance/balance once', async () => {
    const application = await db.leave_applications.findFirst({
      where: { employee_id: employee.id, from_date: new Date('2027-01-05T00:00:00.000Z') },
    });
    const outcomes = await Promise.allSettled([
      leaveService.approveLeave(db, application.id, company.id, 'approver-a', null, true),
      leaveService.approveLeave(db, application.id, company.id, 'approver-b', null, true),
    ]);
    assert.equal(outcomes.filter((result) => result.status === 'fulfilled').length, 1);
    const finalApplication = await db.leave_applications.findUnique({ where: { id: application.id } });
    const balance = await db.leave_balances.findUnique({
      where: { employee_id_leave_type_id_year: { employee_id: employee.id, leave_type_id: leaveType.id, year: 2027 } },
    });
    const attendance = await db.attendance.findMany({
      where: { employee_id: employee.id, date: new Date('2027-01-05T00:00:00.000Z') },
    });
    assert.equal(finalApplication.status, 'approved');
    assert.equal(balance.pending, 0);
    assert.equal(balance.used, 1);
    assert.equal(attendance.length, 1);
    assert.equal(attendance[0].status, 'on_leave');
    await assert.rejects(
      leaveService.approveLeave(db, application.id, company.id, 'approver-c', null, true),
      /ALREADY_DECIDED/
    );
  });

  await t.test('half-day leave writes a half-day attendance status for payroll proration', async () => {
    const application = await leaveService.apply(db, employee.id, company.id, {
      leaveTypeId: leaveType.id,
      fromDate: '2027-01-13',
      toDate: '2027-01-13',
      halfDay: true,
      halfDaySession: 'first_half',
      reason: 'Half-day leave',
    });
    assert.equal(application.days, 0.5);
    await leaveService.approveLeave(db, application.id, company.id, 'approver', null, true);
    const record = await db.attendance.findUnique({
      where: { employee_id_date: { employee_id: employee.id, date: new Date('2027-01-13T00:00:00.000Z') } },
    });
    assert.equal(record.status, 'half_day');
    assert.equal(record.leave_application_id, application.id);
  });

  await t.test('rejection and pending cancellation release reserved balance exactly once', async () => {
    const rejected = await apply(6, 'Reject me');
    await leaveService.rejectLeave(db, rejected.id, company.id, 'approver', 'Not approved', null, true);
    assert.equal((await db.leave_applications.findUnique({ where: { id: rejected.id } })).status, 'rejected');

    const cancelled = await apply(7, 'Cancel me');
    await leaveService.cancelLeave(db, cancelled.id, employee.id, company.id);
    assert.equal((await db.leave_applications.findUnique({ where: { id: cancelled.id } })).status, 'cancelled');

    const balance = await db.leave_balances.findUnique({
      where: { employee_id_leave_type_id_year: { employee_id: employee.id, leave_type_id: leaveType.id, year: 2027 } },
    });
    assert.equal(balance.pending, 0);
    assert.equal(balance.used, 1.5);
  });

  await t.test('approved leave cancellation restores prior attendance or removes leave-created rows', async () => {
    const existingDate = new Date('2027-01-11T00:00:00.000Z');
    await db.attendance.create({
      data: {
        employee_id: employee.id,
        date: existingDate,
        status: 'present',
        check_in: new Date('2027-01-11T03:30:00.000Z'),
      },
    });
    const existingApplication = await apply(11, 'Restore existing attendance');
    await leaveService.approveLeave(db, existingApplication.id, company.id, 'approver', null, true);
    const marked = await db.attendance.findUnique({
      where: { employee_id_date: { employee_id: employee.id, date: existingDate } },
    });
    assert.equal(marked.status, 'on_leave');
    assert.equal(marked.pre_leave_status, 'present');
    assert.equal(marked.leave_application_id, existingApplication.id);

    await leaveService.cancelLeave(db, existingApplication.id, employee.id, company.id);
    const restored = await db.attendance.findUnique({
      where: { employee_id_date: { employee_id: employee.id, date: existingDate } },
    });
    assert.equal(restored.status, 'present');
    assert.equal(restored.leave_application_id, null);
    assert.equal(restored.pre_leave_status, null);

    const createdApplication = await apply(12, 'Remove leave-created attendance');
    await leaveService.approveLeave(db, createdApplication.id, company.id, 'approver', null, true);
    const created = await db.attendance.findUnique({
      where: { employee_id_date: { employee_id: employee.id, date: new Date('2027-01-12T00:00:00.000Z') } },
    });
    assert.equal(created.status, 'on_leave');
    await leaveService.cancelLeave(db, createdApplication.id, employee.id, company.id);
    const removed = await db.attendance.findUnique({
      where: { employee_id_date: { employee_id: employee.id, date: new Date('2027-01-12T00:00:00.000Z') } },
    });
    assert.equal(removed, null);
  });

  await t.test('attendance write failure rolls back approval status and balance movement', async () => {
    const application = await apply(8, 'Rollback me');
    const functionName = `leave_fail_${suffix.replace(/[^a-z0-9]/gi, '')}`;
    const triggerName = `leave_fail_trg_${suffix.replace(/[^a-z0-9]/gi, '')}`;
    let triggerCreated = false;
    try {
      await db.$executeRawUnsafe(`
        CREATE FUNCTION public."${functionName}"() RETURNS trigger
        LANGUAGE plpgsql AS $$
        BEGIN
          IF NEW.employee_id = '${employee.id}' AND NEW.status = 'on_leave' THEN
            RAISE EXCEPTION 'INJECTED_LEAVE_ATTENDANCE_FAILURE';
          END IF;
          RETURN NEW;
        END;
        $$;
      `);
      await db.$executeRawUnsafe(`
        CREATE TRIGGER "${triggerName}"
        BEFORE INSERT OR UPDATE ON attendance
        FOR EACH ROW EXECUTE FUNCTION public."${functionName}"()
      `);
      triggerCreated = true;

      await assert.rejects(
        leaveService.approveLeave(db, application.id, company.id, 'approver', null, true),
        /INJECTED_LEAVE_ATTENDANCE_FAILURE/
      );
    } finally {
      if (triggerCreated) {
        await db.$executeRawUnsafe(`DROP TRIGGER IF EXISTS "${triggerName}" ON attendance`).catch(() => {});
      }
      await db.$executeRawUnsafe(`DROP FUNCTION IF EXISTS public."${functionName}"()`).catch(() => {});
    }

    const finalApplication = await db.leave_applications.findUnique({ where: { id: application.id } });
    const balance = await db.leave_balances.findUnique({
      where: { employee_id_leave_type_id_year: { employee_id: employee.id, leave_type_id: leaveType.id, year: 2027 } },
    });
    const attendance = await db.attendance.findMany({
      where: { employee_id: employee.id, date: new Date('2027-01-08T00:00:00.000Z') },
    });
    assert.equal(finalApplication.status, 'pending');
    assert.equal(balance.pending, 1);
    assert.equal(balance.used, 1.5);
    assert.equal(attendance.length, 0);
  });

  await t.test('application creation rolls back when the pending-balance write fails', async () => {
    const before = await db.leave_balances.findUnique({
      where: { employee_id_leave_type_id_year: { employee_id: employee.id, leave_type_id: leaveType.id, year: 2027 } },
    });
    const functionName = `leave_balance_fail_${suffix}`;
    const triggerName = `leave_balance_fail_trg_${suffix}`;
    let triggerCreated = false;
    try {
      await db.$executeRawUnsafe(`
        CREATE FUNCTION public."${functionName}"() RETURNS trigger
        LANGUAGE plpgsql AS $$
        BEGIN
          IF NEW.employee_id = '${employee.id}' AND NEW.pending > OLD.pending THEN
            RAISE EXCEPTION 'INJECTED_LEAVE_BALANCE_FAILURE';
          END IF;
          RETURN NEW;
        END;
        $$;
      `);
      await db.$executeRawUnsafe(`
        CREATE TRIGGER "${triggerName}"
        BEFORE UPDATE ON leave_balances
        FOR EACH ROW EXECUTE FUNCTION public."${functionName}"()
      `);
      triggerCreated = true;
      await assert.rejects(apply(20, 'Balance failure should roll back application'), /INJECTED_LEAVE_BALANCE_FAILURE/);
    } finally {
      if (triggerCreated) await db.$executeRawUnsafe(`DROP TRIGGER IF EXISTS "${triggerName}" ON leave_balances`).catch(() => {});
      await db.$executeRawUnsafe(`DROP FUNCTION IF EXISTS public."${functionName}"()`).catch(() => {});
    }

    const application = await db.leave_applications.findFirst({
      where: { employee_id: employee.id, from_date: new Date('2027-01-20T00:00:00.000Z') },
    });
    const after = await db.leave_balances.findUnique({
      where: { employee_id_leave_type_id_year: { employee_id: employee.id, leave_type_id: leaveType.id, year: 2027 } },
    });
    assert.equal(application, null);
    assert.equal(after.pending, before.pending);
    assert.equal(after.used, before.used);
  });

  await t.test('approval rolls back its status claim when the balance write fails', async () => {
    const application = await apply(21, 'Approval balance failure');
    const before = await db.leave_balances.findUnique({
      where: { employee_id_leave_type_id_year: { employee_id: employee.id, leave_type_id: leaveType.id, year: 2027 } },
    });
    const functionName = `leave_approve_balance_fail_${suffix}`;
    const triggerName = `leave_approve_balance_fail_trg_${suffix}`;
    let triggerCreated = false;
    try {
      await db.$executeRawUnsafe(`
        CREATE FUNCTION public."${functionName}"() RETURNS trigger
        LANGUAGE plpgsql AS $$
        BEGIN
          IF NEW.employee_id = '${employee.id}' AND NEW.used > OLD.used THEN
            RAISE EXCEPTION 'INJECTED_APPROVAL_BALANCE_FAILURE';
          END IF;
          RETURN NEW;
        END;
        $$;
      `);
      await db.$executeRawUnsafe(`
        CREATE TRIGGER "${triggerName}"
        BEFORE UPDATE ON leave_balances
        FOR EACH ROW EXECUTE FUNCTION public."${functionName}"()
      `);
      triggerCreated = true;
      await assert.rejects(
        leaveService.approveLeave(db, application.id, company.id, 'approver', null, true),
        /INJECTED_APPROVAL_BALANCE_FAILURE/
      );
    } finally {
      if (triggerCreated) await db.$executeRawUnsafe(`DROP TRIGGER IF EXISTS "${triggerName}" ON leave_balances`).catch(() => {});
      await db.$executeRawUnsafe(`DROP FUNCTION IF EXISTS public."${functionName}"()`).catch(() => {});
    }

    const finalApplication = await db.leave_applications.findUnique({ where: { id: application.id } });
    const after = await db.leave_balances.findUnique({
      where: { employee_id_leave_type_id_year: { employee_id: employee.id, leave_type_id: leaveType.id, year: 2027 } },
    });
    const attendance = await db.attendance.findMany({
      where: { employee_id: employee.id, date: new Date('2027-01-21T00:00:00.000Z') },
    });
    assert.equal(finalApplication.status, 'pending');
    assert.equal(after.pending, before.pending);
    assert.equal(after.used, before.used);
    assert.equal(attendance.length, 0);
  });

  await t.test('rejection and pending cancellation roll back status when balance release fails', async () => {
    const rejected = await apply(22, 'Reject balance rollback');
    const cancelled = await apply(25, 'Cancel balance rollback');
    const before = await db.leave_balances.findUnique({
      where: { employee_id_leave_type_id_year: { employee_id: employee.id, leave_type_id: leaveType.id, year: 2027 } },
    });
    const functionName = `leave_release_balance_fail_${suffix}`;
    const triggerName = `leave_release_balance_fail_trg_${suffix}`;
    let triggerCreated = false;
    try {
      await db.$executeRawUnsafe(`
        CREATE FUNCTION public."${functionName}"() RETURNS trigger
        LANGUAGE plpgsql AS $$
        BEGIN
          IF NEW.employee_id = '${employee.id}' AND NEW.pending < OLD.pending AND NEW.used = OLD.used THEN
            RAISE EXCEPTION 'INJECTED_BALANCE_RELEASE_FAILURE';
          END IF;
          RETURN NEW;
        END;
        $$;
      `);
      await db.$executeRawUnsafe(`
        CREATE TRIGGER "${triggerName}"
        BEFORE UPDATE ON leave_balances
        FOR EACH ROW EXECUTE FUNCTION public."${functionName}"()
      `);
      triggerCreated = true;
      await assert.rejects(
        leaveService.rejectLeave(db, rejected.id, company.id, 'approver', 'Not approved', null, true),
        /INJECTED_BALANCE_RELEASE_FAILURE/
      );
      await assert.rejects(
        leaveService.cancelLeave(db, cancelled.id, employee.id, company.id),
        /INJECTED_BALANCE_RELEASE_FAILURE/
      );
    } finally {
      if (triggerCreated) await db.$executeRawUnsafe(`DROP TRIGGER IF EXISTS "${triggerName}" ON leave_balances`).catch(() => {});
      await db.$executeRawUnsafe(`DROP FUNCTION IF EXISTS public."${functionName}"()`).catch(() => {});
    }

    const [rejectedAfter, cancelledAfter, balanceAfter] = await Promise.all([
      db.leave_applications.findUnique({ where: { id: rejected.id } }),
      db.leave_applications.findUnique({ where: { id: cancelled.id } }),
      db.leave_balances.findUnique({
        where: { employee_id_leave_type_id_year: { employee_id: employee.id, leave_type_id: leaveType.id, year: 2027 } },
      }),
    ]);
    assert.equal(rejectedAfter.status, 'pending');
    assert.equal(cancelledAfter.status, 'pending');
    assert.equal(balanceAfter.pending, before.pending);
  });

  await t.test('concurrent cancellation has one winner and reverses the pending balance once', async () => {
    const application = await apply(26, 'Concurrent cancellation');
    const before = await db.leave_balances.findUnique({
      where: { employee_id_leave_type_id_year: { employee_id: employee.id, leave_type_id: leaveType.id, year: 2027 } },
    });
    const outcomes = await Promise.allSettled([
      leaveService.cancelLeave(db, application.id, employee.id, company.id),
      leaveService.cancelLeave(db, application.id, employee.id, company.id),
    ]);
    assert.equal(outcomes.filter((result) => result.status === 'fulfilled').length, 1);
    const finalApplication = await db.leave_applications.findUnique({ where: { id: application.id } });
    const after = await db.leave_balances.findUnique({
      where: { employee_id_leave_type_id_year: { employee_id: employee.id, leave_type_id: leaveType.id, year: 2027 } },
    });
    assert.equal(finalApplication.status, 'cancelled');
    assert.equal(after.pending, before.pending - 1);
    await assert.rejects(
      leaveService.cancelLeave(db, application.id, employee.id, company.id),
      /CANNOT_CANCEL/
    );
  });


  await t.test('approved cancellation rolls back status and balance when attendance restoration fails', async () => {
    const attendanceDate = new Date('2027-01-27T00:00:00.000Z');
    await db.attendance.create({
      data: {
        employee_id: employee.id,
        date: attendanceDate,
        status: 'present',
        check_in: new Date('2027-01-27T03:30:00.000Z'),
      },
    });
    const application = await apply(27, 'Cancellation attendance rollback');
    await leaveService.approveLeave(db, application.id, company.id, 'approver', null, true);
    const before = await db.leave_balances.findUnique({
      where: { employee_id_leave_type_id_year: { employee_id: employee.id, leave_type_id: leaveType.id, year: 2027 } },
    });
    const functionName = `leave_restore_fail_${suffix}`;
    const triggerName = `leave_restore_fail_trg_${suffix}`;
    let triggerCreated = false;
    try {
      await db.$executeRawUnsafe(`
        CREATE FUNCTION public."${functionName}"() RETURNS trigger
        LANGUAGE plpgsql AS $$
        BEGIN
          IF OLD.leave_application_id = '${application.id}' AND NEW.leave_application_id IS NULL THEN
            RAISE EXCEPTION 'INJECTED_ATTENDANCE_RESTORE_FAILURE';
          END IF;
          RETURN NEW;
        END;
        $$;
      `);
      await db.$executeRawUnsafe(`
        CREATE TRIGGER "${triggerName}"
        BEFORE UPDATE ON attendance
        FOR EACH ROW EXECUTE FUNCTION public."${functionName}"()
      `);
      triggerCreated = true;
      await assert.rejects(
        leaveService.cancelLeave(db, application.id, employee.id, company.id),
        /INJECTED_ATTENDANCE_RESTORE_FAILURE/
      );
    } finally {
      if (triggerCreated) await db.$executeRawUnsafe(`DROP TRIGGER IF EXISTS "${triggerName}" ON attendance`).catch(() => {});
      await db.$executeRawUnsafe(`DROP FUNCTION IF EXISTS public."${functionName}"()`).catch(() => {});
    }

    const finalApplication = await db.leave_applications.findUnique({ where: { id: application.id } });
    const after = await db.leave_balances.findUnique({
      where: { employee_id_leave_type_id_year: { employee_id: employee.id, leave_type_id: leaveType.id, year: 2027 } },
    });
    const restored = await db.attendance.findUnique({
      where: { employee_id_date: { employee_id: employee.id, date: attendanceDate } },
    });
    assert.equal(finalApplication.status, 'approved');
    assert.equal(after.pending, before.pending);
    assert.equal(after.used, before.used);
    assert.equal(restored.status, 'on_leave');
    assert.equal(restored.leave_application_id, application.id);
  });

});
