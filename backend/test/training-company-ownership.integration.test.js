'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const DATABASE_URL = process.env.OPERATIONAL_RESTRICTED_TEST_DATABASE_URL;

test('training nominations and attendance cannot reference another company employee', {
  skip: !DATABASE_URL && 'OPERATIONAL_RESTRICTED_TEST_DATABASE_URL is not configured',
}, async (t) => {
  const { PrismaClient } = require('@prisma/client');
  const db = new PrismaClient({ datasources: { db: { url: DATABASE_URL } } });
  const trainingService = require('../modules/training/training.service');
  t.after(() => db.$disconnect());

  const companyA = await db.companies.create({ data: { name: 'Training Isolation A' } });
  const companyB = await db.companies.create({ data: { name: 'Training Isolation B' } });
  const employeeA = await db.employees.create({
    data: { company_id: companyA.id, employee_code: 'TRAIN-A-001', first_name: 'Asha', last_name: 'Rao', status: 'active' },
  });
  const employeeB = await db.employees.create({
    data: { company_id: companyB.id, employee_code: 'TRAIN-B-001', first_name: 'Bilal', last_name: 'Khan', status: 'active' },
  });
  const employeeC = await db.employees.create({
    data: { company_id: companyA.id, employee_code: 'TRAIN-A-002', first_name: 'Charu', last_name: 'Mehta', status: 'active', reporting_to: employeeA.id },
  });
  const departmentA = await db.departments.create({ data: { company_id: companyA.id, name: 'Training Department A' } });
  const departmentB = await db.departments.create({ data: { company_id: companyB.id, name: 'Training Department B' } });
  const training = await db.trainings.create({
    data: {
      company_id: companyA.id,
      name: 'Company A training',
      start_date: new Date('2026-12-01T00:00:00.000Z'),
      end_date: new Date('2026-12-02T00:00:00.000Z'),
      duration_hours: 2,
      status: 'scheduled',
    },
  });
  const capacityTraining = await db.trainings.create({
    data: { company_id: companyA.id, name: 'Capacity training', start_date: new Date('2027-01-10T00:00:00.000Z'), max_participants: 1 },
  });
  const concurrentTraining = await db.trainings.create({
    data: { company_id: companyA.id, name: 'Concurrent capacity training', start_date: new Date('2027-01-11T00:00:00.000Z'), max_participants: 1 },
  });
  const nominationA = await db.training_nominations.create({
    data: { training_id: training.id, employee_id: employeeA.id, status: 'nominated' },
  });
  const nominationB = await db.training_nominations.create({
    data: { training_id: training.id, employee_id: employeeB.id, status: 'nominated' },
  });
  const attendanceA = await db.training_attendance.create({
    data: { training_id: training.id, employee_id: employeeA.id, attended: true },
  });
  const attendanceB = await db.training_attendance.create({
    data: { training_id: training.id, employee_id: employeeB.id, attended: true },
  });
  const feedbackA = await db.training_feedback.create({
    data: { training_id: training.id, employee_id: employeeA.id, overall_rating: 5, comments: 'Company A feedback' },
  });
  const feedbackB = await db.training_feedback.create({
    data: { training_id: training.id, employee_id: employeeB.id, overall_rating: 1, comments: 'Company B private feedback' },
  });

  t.after(async () => {
    await db.training_feedback.deleteMany({ where: { id: { in: [feedbackA.id, feedbackB.id] } } });
    await db.training_attendance.deleteMany({ where: { training_id: { in: [training.id, capacityTraining.id, concurrentTraining.id] } } });
    await db.training_nominations.deleteMany({ where: { training_id: { in: [training.id, capacityTraining.id, concurrentTraining.id] } } });
    await db.trainings.deleteMany({ where: { company_id: companyA.id } });
    await db.departments.deleteMany({ where: { id: { in: [departmentA.id, departmentB.id] } } });
    await db.employees.deleteMany({ where: { id: { in: [employeeA.id, employeeB.id, employeeC.id] } } });
    await db.companies.deleteMany({ where: { id: { in: [companyA.id, companyB.id] } } });
  });

  await assert.rejects(
    () => trainingService.update(db, companyB.id, training.id, { name: 'Foreign update attempt' }),
    { message: 'NOT_FOUND' },
  );
  await assert.rejects(
    () => trainingService.remove(db, companyB.id, training.id),
    { message: 'NOT_FOUND' },
  );
  await assert.rejects(
    () => trainingService.submitFeedback(db, companyA.id, training.id, employeeB.id, { overallRating: 1 }),
    { message: 'NOT_FOUND' },
  );

  const updatedTraining = await trainingService.update(db, companyA.id, training.id, { name: 'Company A training updated' });
  assert.equal(updatedTraining.name, 'Company A training updated');

  await assert.rejects(
    () => trainingService.markAttendance(db, companyA.id, training.id, [], null, true),
    { message: 'ATTENDANCE_RECORDS_REQUIRED' },
  );
  await assert.rejects(
    () => trainingService.markAttendance(db, companyA.id, training.id, [{ employeeId: employeeC.id, attended: true }], null, true),
    { message: 'NOT_NOMINATED' },
  );
  await assert.rejects(
    () => trainingService.submitFeedback(db, companyA.id, training.id, employeeC.id, { overallRating: 4 }),
    { message: 'NOT_NOMINATED' },
  );
  const nominationC = await db.training_nominations.create({
    data: { training_id: training.id, employee_id: employeeC.id, status: 'nominated' },
  });
  await assert.rejects(
    () => trainingService.submitFeedback(db, companyA.id, training.id, employeeC.id, { overallRating: 4 }),
    { message: 'ATTENDANCE_REQUIRED' },
  );

  const marked = await trainingService.markAttendance(db, companyA.id, training.id, [
    { employeeId: employeeA.id, attended: true, hoursAttended: 2 },
  ], null, true);
  await trainingService.markAttendance(
    db, companyA.id, training.id,
    [{ employeeId: employeeC.id, attended: true, hoursAttended: 2 }],
    employeeA.id, false,
  );
  await trainingService.markAttendance(
    db, companyA.id, training.id,
    [{ employeeId: employeeC.id, attended: true, hoursAttended: 2 }],
    employeeA.id, false,
  );
  assert.equal(marked.length, 1);
  assert.equal(marked[0].attended, true);
  const completedTraining = await db.trainings.findFirst({
    where: { id: training.id, company_id: companyA.id },
    select: { status: true },
  });
  assert.equal(completedTraining.status, 'completed');

  const updatedFeedback = await trainingService.submitFeedback(db, companyA.id, training.id, employeeA.id, {
    overallRating: 4,
    comments: 'Updated same-company feedback',
  });
  assert.equal(updatedFeedback.comments, 'Updated same-company feedback');

  const listedTrainings = await trainingService.list(db, companyA.id, {}, null, true);
  const listedTraining = listedTrainings.find((row) => row.id === training.id);
  assert.deepEqual(listedTraining._count, { nominations: 2, attendance: 2 });

  const nominations = await trainingService.listNominations(db, companyA.id, training.id, null, true);
  assert.deepEqual(nominations.map((row) => row.employee_id).sort(), [employeeA.id, employeeC.id].sort());

  await t.test('training management only exposes direct-report participant data to managers', async () => {
    const managerTrainings = await trainingService.list(db, companyA.id, {}, employeeA.id, false);
    const managerTraining = managerTrainings.find((row) => row.id === training.id);
    assert.deepEqual(managerTraining._count, { nominations: 1, attendance: 1 });
    const managerNominations = await trainingService.listNominations(db, companyA.id, training.id, employeeA.id, false);
    assert.deepEqual(managerNominations.map((row) => row.employee_id), [employeeC.id]);
    const managerDetail = await trainingService.get(db, companyA.id, training.id, employeeA.id, false);
    assert.deepEqual(managerDetail.nominations.map((row) => row.employee_id), [employeeC.id]);
    assert.deepEqual(managerDetail.attendance.map((row) => row.employee_id), [employeeC.id]);
    await assert.rejects(
      () => trainingService.markAttendance(db, companyA.id, training.id, [{ employeeId: employeeA.id, attended: true }], employeeA.id, false),
      { message: 'NOT_FOUND' },
    );
    await assert.rejects(
      () => trainingService.nominate(db, companyA.id, training.id, { employeeIds: [employeeA.id], nominatedBy: null, managerEmployeeId: employeeA.id, isHR: false }),
      { message: 'NOT_FOUND' },
    );
  });


  await t.test('training detail hides feedback authored by a foreign-company employee', async () => {
    const detail = await trainingService.get(db, companyA.id, training.id, null, true);
    assert.deepEqual(detail.feedback.map((row) => row.id), [feedbackA.id]);
    assert.equal(detail.feedback.some((row) => row.comments === 'Company B private feedback'), false);
  });

  await assert.rejects(
    () => trainingService.nominate(db, companyA.id, training.id, { employeeIds: [employeeB.id], nominatedBy: null, isHR: true }),
    { message: 'NOT_FOUND' },
  );

  await t.test('training capacity is enforced under concurrent nominations', async () => {
    const first = await trainingService.nominate(db, companyA.id, capacityTraining.id, { employeeIds: [employeeA.id], nominatedBy: null, isHR: true });
    assert.equal(first.length, 1);
    await assert.rejects(
      () => trainingService.nominate(db, companyA.id, capacityTraining.id, { employeeIds: [employeeC.id], nominatedBy: null, isHR: true }),
      { message: 'TRAINING_CAPACITY_EXCEEDED' },
    );

    const outcomes = await Promise.allSettled([
      trainingService.nominate(db, companyA.id, concurrentTraining.id, { employeeIds: [employeeA.id], nominatedBy: null, isHR: true }),
      trainingService.nominate(db, companyA.id, concurrentTraining.id, { employeeIds: [employeeC.id], nominatedBy: null, isHR: true }),
    ]);
    assert.equal(outcomes.filter((result) => result.status === 'fulfilled').length, 1);
    const rejected = outcomes.find((result) => result.status === 'rejected');
    assert.equal(rejected.reason.message, 'TRAINING_CAPACITY_EXCEEDED');
    assert.equal(await db.training_nominations.count({ where: { training_id: concurrentTraining.id } }), 1);
  });

  await assert.rejects(
    () => trainingService.removeNomination(db, companyA.id, training.id, employeeB.id, null, true),
    { message: 'NOT_FOUND' },
  );
  await assert.rejects(
    () => trainingService.markAttendance(db, companyA.id, training.id, [{ employeeId: employeeB.id, attended: true }], null, true),
    { message: 'NOT_FOUND' },
  );
});
