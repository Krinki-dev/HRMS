'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const DATABASE_URL = process.env.OPERATIONAL_RESTRICTED_TEST_DATABASE_URL;

test('performance goals and appraisals cannot cross company boundaries through shared cycles', {
  skip: !DATABASE_URL && 'OPERATIONAL_RESTRICTED_TEST_DATABASE_URL is not configured',
}, async (t) => {
  const { PrismaClient } = require('@prisma/client');
  const db = new PrismaClient({ datasources: { db: { url: DATABASE_URL } } });
  const performance = require('../modules/performance/performance.service');
  t.after(() => db.$disconnect());

  const companyA = await db.companies.create({ data: { name: 'Performance Isolation A' } });
  const companyB = await db.companies.create({ data: { name: 'Performance Isolation B' } });
  const employeeA = await db.employees.create({
    data: { company_id: companyA.id, employee_code: 'PERF-A-001', first_name: 'Asha', last_name: 'Rao', status: 'active' },
  });
  const employeeB = await db.employees.create({
    data: { company_id: companyB.id, employee_code: 'PERF-B-001', first_name: 'Bilal', last_name: 'Khan', status: 'active' },
  });
  const cycleA = await db.appraisal_cycles.create({
    data: {
      company_id: companyA.id,
      name: 'Company A Review Cycle',
      period_start: new Date('2026-04-01T00:00:00.000Z'),
      period_end: new Date('2027-03-31T23:59:59.000Z'),
      status: 'active',
    },
  });
  const cycleB = await db.appraisal_cycles.create({
    data: {
      company_id: companyB.id,
      name: 'Company B Review Cycle',
      period_start: new Date('2026-04-01T00:00:00.000Z'),
      period_end: new Date('2027-03-31T23:59:59.000Z'),
      status: 'active',
    },
  });
  const roleA = await db.roles.create({
    data: { company_id: companyA.id, name: 'Performance Approver A', permissions: '[]' },
  });
  const approverA = await db.users.create({
    data: {
      company_id: companyA.id,
      role_id: roleA.id,
      email: 'performance-approver-a@example.test',
      password_hash: 'test-only-hash',
    },
  });

  const goalA = await db.performance_goals.create({
    data: { employee_id: employeeA.id, cycle_id: cycleA.id, title: 'Company A goal', weightage: 50, status: 'draft' },
  });
  const goalB = await db.performance_goals.create({
    data: { employee_id: employeeB.id, cycle_id: cycleA.id, title: 'Foreign Company B goal', weightage: 50, status: 'draft' },
  });
  const appraisalA = await db.appraisals.create({
    data: { employee_id: employeeA.id, cycle_id: cycleA.id, type: 'self', status: 'submitted', overall_rating: 4 },
  });
  const appraisalB = await db.appraisals.create({
    data: { employee_id: employeeB.id, cycle_id: cycleA.id, type: 'final', status: 'submitted', overall_rating: 5 },
  });

  t.after(async () => {
    await db.appraisals.deleteMany({ where: { employee_id: employeeA.id, cycle_id: cycleA.id, type: { in: ['manager', 'final'] } } });
    await db.appraisals.deleteMany({ where: { id: { in: [appraisalA.id, appraisalB.id] } } });
    await db.performance_goals.deleteMany({ where: { id: { in: [goalA.id, goalB.id] } } });
    await db.users.deleteMany({ where: { id: approverA.id } });
    await db.roles.deleteMany({ where: { id: roleA.id } });
    await db.appraisal_cycles.deleteMany({ where: { id: { in: [cycleA.id, cycleB.id] } } });
    await db.employees.deleteMany({ where: { id: { in: [employeeA.id, employeeB.id] } } });
    await db.companies.deleteMany({ where: { id: { in: [companyA.id, companyB.id] } } });
  });

  await t.test('dashboard counts only goals and appraisals for company employees', async () => {
    const result = await performance.dashboard(db, companyA.id);
    assert.equal(result.stats.totalGoals, 1);
    assert.equal(result.stats.selfDone, 1);
    assert.equal(result.stats.finalized, 0);
    assert.deepEqual(result.ratingDist.map((row) => row.count), [0, 0, 0, 0, 0]);
  });

  await t.test('team goal and appraisal lists exclude foreign employee records on a local cycle', async () => {
    const goals = await performance.listTeamGoals(db, companyA.id, cycleA.id);
    assert.deepEqual(goals.map((goal) => goal.id), [goalA.id]);
    const appraisals = await performance.getTeamAppraisals(db, companyA.id, cycleA.id);
    assert.deepEqual(appraisals.map((appraisal) => appraisal.id), [appraisalA.id]);
  });

  await t.test('foreign appraisal cycles cannot be updated, activated or closed', async () => {
    await assert.rejects(
      () => performance.updateCycle(db, companyA.id, cycleB.id, { name: 'Hijacked cycle' }),
      { message: 'CYCLE_NOT_FOUND' },
    );
    await assert.rejects(
      () => performance.activateCycle(db, companyA.id, cycleB.id),
      { message: 'CYCLE_NOT_FOUND' },
    );
    await assert.rejects(
      () => performance.closeCycle(db, companyA.id, cycleB.id),
      { message: 'CYCLE_NOT_FOUND' },
    );
    const [foreignCycle, companyACycle] = await Promise.all([
      db.appraisal_cycles.findUnique({ where: { id: cycleB.id }, select: { name: true, status: true } }),
      db.appraisal_cycles.findUnique({ where: { id: cycleA.id }, select: { status: true } }),
    ]);
    assert.deepEqual(foreignCycle, { name: 'Company B Review Cycle', status: 'active' });
    assert.equal(companyACycle.status, 'active');
  });

  await t.test('finalization creates a separate final appraisal without overwriting self or manager submissions', async () => {
    const managerAppraisal = await db.appraisals.create({
      data: {
        employee_id: employeeA.id, cycle_id: cycleA.id, type: 'manager',
        status: 'submitted', overall_rating: 4.5, goal_ratings: '[]',
        comments: 'Manager review complete.', submitted_by: approverA.id, submitted_at: new Date(),
      },
    });
    const finalized = await performance.finalizeAppraisal(
      db, companyA.id, managerAppraisal.id, approverA.id,
      { overallRating: 4.5, comments: 'Final review approved.' },
    );
    assert.equal(finalized.type, 'final');
    assert.equal(finalized.status, 'submitted');
    assert.equal(finalized.overall_rating, 4.5);
    assert.equal(finalized.submitted_by, approverA.id);

    const [selfSource, managerSource, dashboard] = await Promise.all([
      db.appraisals.findUnique({ where: { id: appraisalA.id } }),
      db.appraisals.findUnique({ where: { id: managerAppraisal.id } }),
      performance.dashboard(db, companyA.id),
    ]);
    assert.equal(selfSource.type, 'self');
    assert.equal(selfSource.overall_rating, 4);
    assert.equal(managerSource.type, 'manager');
    assert.equal(managerSource.overall_rating, 4.5);
    assert.equal(dashboard.stats.finalized, 1);

    await assert.rejects(
      () => performance.finalizeAppraisal(db, companyA.id, managerAppraisal.id, approverA.id, { overallRating: 5 }),
      { message: 'ALREADY_FINALIZED' },
    );
  });

  await t.test('approval and finalization reject foreign employee child records', async () => {
    await assert.rejects(
      () => performance.approveGoal(db, companyA.id, approverA.id, goalB.id),
      { message: 'NOT_FOUND' },
    );
    await assert.rejects(
      () => performance.finalizeAppraisal(db, companyA.id, appraisalB.id, approverA.id, { overallRating: 5 }),
      { message: 'NOT_FOUND' },
    );
    const unchangedGoal = await db.performance_goals.findUnique({ where: { id: goalB.id }, select: { status: true } });
    const unchangedAppraisal = await db.appraisals.findUnique({ where: { id: appraisalB.id }, select: { status: true } });
    assert.equal(unchangedGoal.status, 'draft');
    assert.equal(unchangedAppraisal.status, 'submitted');
  });
});
