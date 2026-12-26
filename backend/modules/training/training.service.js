async function getTrainingManagerScope(db, companyId, managerEmployeeId, isHR) {
  if (isHR) return { employeeIds: null, departmentId: null };
  if (!managerEmployeeId) return { employeeIds: [], departmentId: null };
  const manager = await db.employees.findFirst({
    where: { id: managerEmployeeId, company_id: companyId, deleted_at: null },
    select: { id: true, department_id: true },
  });
  if (!manager) return { employeeIds: [], departmentId: null };
  const reports = await db.employees.findMany({
    where: { company_id: companyId, reporting_to: manager.id, deleted_at: null },
    select: { id: true },
  });
  return { employeeIds: reports.map((employee) => employee.id), departmentId: manager.department_id };
}

﻿const trainingService = {

  list: async (db, companyId, { status, upcoming } = {}, managerEmployeeId = null, isHR = false) => {
    const where = { company_id: companyId, deleted_at: null };
    if (status) where.status = status;
    if (upcoming) where.start_date = { gte: new Date() };
    const trainings = await db.trainings.findMany({
      where,
      orderBy: { start_date: 'asc' },
    });
    const scope = await getTrainingManagerScope(db, companyId, managerEmployeeId, isHR);
    let employeeIds = scope.employeeIds;
    if (isHR) {
      const companyEmployees = await db.employees.findMany({
        where: { company_id: companyId, deleted_at: null },
        select: { id: true },
      });
      employeeIds = companyEmployees.map((employee) => employee.id);
    }
    let visibleTrainings = trainings;
    if (!isHR) {
      const teamNominations = employeeIds.length ? await db.training_nominations.findMany({
        where: { employee_id: { in: employeeIds }, training: { company_id: companyId, deleted_at: null } },
        select: { training_id: true },
      }) : [];
      const teamTrainingIds = new Set(teamNominations.map((row) => row.training_id));
      visibleTrainings = trainings.filter((training) =>
        !training.target_dept_id
        || training.target_dept_id === scope.departmentId
        || teamTrainingIds.has(training.id)
      );
    }
    const trainingIds = visibleTrainings.map((training) => training.id);
    if (!trainingIds.length) return [];
    if (!employeeIds.length) {
      return visibleTrainings.map((training) => ({ ...training, _count: { nominations: 0, attendance: 0 } }));
    }
    if (!employeeIds.length) {
      return visibleTrainings.map((training) => ({ ...training, _count: { nominations: 0, attendance: 0 } }));
    }
    const [nominationCounts, attendanceCounts] = await Promise.all([
      db.training_nominations.groupBy({
        by: ['training_id'],
        where: { training_id: { in: trainingIds }, employee_id: { in: employeeIds } },
        _count: { _all: true },
      }),
      db.training_attendance.groupBy({
        by: ['training_id'],
        where: { training_id: { in: trainingIds }, employee_id: { in: employeeIds } },
        _count: { _all: true },
      }),
    ]);
    const nominationsByTraining = new Map(nominationCounts.map((row) => [row.training_id, row._count._all]));
    const attendanceByTraining = new Map(attendanceCounts.map((row) => [row.training_id, row._count._all]));
    return trainings.map((training) => ({
      ...training,
      _count: {
        nominations: nominationsByTraining.get(training.id) || 0,
        attendance: attendanceByTraining.get(training.id) || 0,
      },
    }));
  },

  create: async (db, companyId, data) => db.$transaction(async (tx) => {
    const trainerEmployeeId = data.trainerEmpId || null;
    if (trainerEmployeeId) {
      const trainer = await tx.employees.findFirst({
        where: {
          id: trainerEmployeeId,
          company_id: companyId,
          deleted_at: null,
          status: { in: ['active', 'probation', 'notice'] },
        },
        select: { id: true },
      });
      if (!trainer) throw new Error('NOT_FOUND');
    }

    const targetDeptId = data.targetDeptId || null;
    if (targetDeptId) {
      const department = await tx.departments.findFirst({
        where: { id: targetDeptId, company_id: companyId, is_active: true, deleted_at: null },
        select: { id: true },
      });
      if (!department) throw new Error('NOT_FOUND');
    }

    const maxParticipants = data.maxParticipants == null || data.maxParticipants === ''
      ? null
      : Number(data.maxParticipants);
    if (maxParticipants !== null && (!Number.isSafeInteger(maxParticipants) || maxParticipants < 1)) {
      throw new Error('INVALID_MAX_PARTICIPANTS');
    }

    return tx.trainings.create({
      data: {
        company_id:          companyId,
        name:                data.name,
        type:                data.type           || 'internal',
        trainer_name:        data.trainerName    || null,
        trainer_type:        data.trainerType    || 'external',
        trainer_employee_id: trainerEmployeeId,
        start_date:          new Date(data.startDate),
        end_date:            data.endDate        ? new Date(data.endDate)  : null,
        duration_hours:      data.durationHours  ? parseFloat(data.durationHours) : null,
        venue:               data.venue          || null,
        platform:            data.platform       || null,
        max_participants:    maxParticipants,
        target_dept_id:      targetDeptId,
        cost:                data.cost           ? parseInt(data.cost) : null,
        status:              'upcoming',
      },
    });
  }),

  get: async (db, companyId, id, managerEmployeeId = null, isHR = false) => {
    const t = await db.trainings.findFirst({
      where: { id, company_id: companyId, deleted_at: null },
      include: {
        nominations: true,
        attendance:  true,
        feedback:    true,
      },
    });
    if (!t) throw new Error('NOT_FOUND');

    const scope = await getTrainingManagerScope(db, companyId, managerEmployeeId, isHR);
    const scopeIds = isHR ? null : new Set(scope.employeeIds);
    const visibleToManager = isHR
      || !t.target_dept_id
      || t.target_dept_id === scope.departmentId
      || t.nominations.some((nomination) => scopeIds.has(nomination.employee_id));
    if (!visibleToManager) throw new Error('NOT_FOUND');

    const scopedNominations = isHR ? t.nominations : t.nominations.filter((row) => scopeIds.has(row.employee_id));
    const scopedAttendance = isHR ? t.attendance : t.attendance.filter((row) => scopeIds.has(row.employee_id));
    const scopedFeedback = isHR ? t.feedback : t.feedback.filter((row) => scopeIds.has(row.employee_id));
    const empIds = [...new Set([
      ...scopedNominations.map(n => n.employee_id),
      ...scopedAttendance.map(a => a.employee_id),
      ...scopedFeedback.map(f => f.employee_id),
    ])];
    const emps = await db.employees.findMany({
      where: { id: { in: empIds }, company_id: companyId },
      select: { id: true, first_name: true, last_name: true, employee_code: true, deleted_at: true },
    });
    const empMap = Object.fromEntries(emps.map(({ deleted_at, ...employee }) => [employee.id, employee]));
    const activeEmployeeIds = new Set(emps.filter((employee) => !employee.deleted_at).map((employee) => employee.id));
    const ownedNominations = scopedNominations.filter(n => activeEmployeeIds.has(n.employee_id));
    const ownedAttendance = scopedAttendance.filter(a => activeEmployeeIds.has(a.employee_id));
    // Feedback is historical employee-authored data: retain soft-deleted authors
    // from this company, but never expose feedback linked to a foreign employee.
    const ownedFeedback = scopedFeedback.filter(f => empMap[f.employee_id]);

    return {
      ...t,
      nominations: ownedNominations.map(n => ({ ...n, employee: empMap[n.employee_id] })),
      attendance:  ownedAttendance.map(a => ({ ...a, employee: empMap[a.employee_id] })),
      feedback:    ownedFeedback.map(f => ({ ...f, employee: empMap[f.employee_id] })),
    };
  },

  update: async (db, companyId, id, data) => db.$transaction(async (tx) => {
    const training = await tx.trainings.findFirst({
      where: { id, company_id: companyId, deleted_at: null },
    });
    if (!training) throw new Error('NOT_FOUND');

    const result = await tx.trainings.updateMany({
      where: { id, company_id: companyId, deleted_at: null },
      data: {
        name:           data.name           ?? training.name,
        trainer_name:   data.trainerName    ?? training.trainer_name,
        start_date:     data.startDate      ? new Date(data.startDate) : training.start_date,
        end_date:       data.endDate        ? new Date(data.endDate)   : training.end_date,
        venue:          data.venue          ?? training.venue,
        platform:       data.platform       ?? training.platform,
        status:         data.status         ?? training.status,
        duration_hours: data.durationHours != null ? parseFloat(data.durationHours) : training.duration_hours,
      },
    });
    if (result.count !== 1) throw new Error('NOT_FOUND');
    return tx.trainings.findFirst({ where: { id, company_id: companyId, deleted_at: null } });
  }),

  remove: async (db, companyId, id) => {
    const result = await db.trainings.updateMany({
      where: { id, company_id: companyId, deleted_at: null },
      data: { deleted_at: new Date() },
    });
    if (result.count !== 1) throw new Error('NOT_FOUND');
    return db.trainings.findFirst({ where: { id, company_id: companyId } });
  },

  listNominations: async (db, companyId, trainingId, managerEmployeeId = null, isHR = false) => {
    const training = await db.trainings.findFirst({ where: { id: trainingId, company_id: companyId, deleted_at: null } });
    if (!training) throw new Error('NOT_FOUND');
    const scope = await getTrainingManagerScope(db, companyId, managerEmployeeId, isHR);
    const rows = await db.training_nominations.findMany({
      where: {
        training_id: training.id,
        ...(!isHR ? { employee_id: { in: scope.employeeIds } } : {}),
      },
      orderBy: { created_at: 'asc' },
    });
    const employeeIds = [...new Set(rows.map((row) => row.employee_id).filter(Boolean))];
    if (!employeeIds.length) return [];
    const ownedEmployees = await db.employees.findMany({
      where: { id: { in: employeeIds }, company_id: companyId, deleted_at: null },
      select: { id: true },
    });
    const ownedIds = new Set(ownedEmployees.map((employee) => employee.id));
    return rows.filter((row) => ownedIds.has(row.employee_id));
  },

  nominate: async (db, companyId, trainingId, { employeeIds = [], nominatedBy, managerEmployeeId = null, isHR = false }) => db.$transaction(async (tx) => {
    if (!Array.isArray(employeeIds)) throw new Error('INVALID_NOMINATION_LIST');
    const training = await tx.trainings.findFirst({
      where: { id: trainingId, company_id: companyId, deleted_at: null },
      select: { id: true, max_participants: true },
    });
    if (!training) throw new Error('NOT_FOUND');

    const uniqueEmployeeIds = [...new Set(employeeIds)];
    if (nominatedBy) {
      const nominator = await tx.users.findFirst({
        where: { id: nominatedBy, company_id: companyId, is_active: true, deleted_at: null },
        select: { id: true },
      });
      if (!nominator) throw new Error('NOT_FOUND');
    }
    const employees = uniqueEmployeeIds.length ? await tx.employees.findMany({
      where: { id: { in: uniqueEmployeeIds }, company_id: companyId, deleted_at: null },
      select: { id: true },
    }) : [];
    if (employees.length !== uniqueEmployeeIds.length) throw new Error('NOT_FOUND');
    const scope = await getTrainingManagerScope(tx, companyId, managerEmployeeId, isHR);
    if (!isHR && uniqueEmployeeIds.some((employeeId) => !scope.employeeIds.includes(employeeId))) {
      throw new Error('NOT_FOUND');
    }

    const lockKey = `training-nomination-capacity:${companyId}:${training.id}`;
    await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended(${lockKey}, 0))`;
    const existingRows = await tx.training_nominations.findMany({
      where: { training_id: training.id },
      select: { employee_id: true },
    });
    const existingIds = [...new Set(existingRows.map((row) => row.employee_id))];
    const existingEmployees = existingIds.length ? await tx.employees.findMany({
      where: { id: { in: existingIds }, company_id: companyId, deleted_at: null },
      select: { id: true },
    }) : [];
    const existingOwnedIds = new Set(existingEmployees.map((employee) => employee.id));
    const newEmployeeIds = uniqueEmployeeIds.filter((employeeId) => !existingOwnedIds.has(employeeId));

    if (training.max_participants != null
      && existingOwnedIds.size + newEmployeeIds.length > training.max_participants) {
      throw new Error('TRAINING_CAPACITY_EXCEEDED');
    }

    const results = [];
    for (const employeeId of newEmployeeIds) {
      results.push(await tx.training_nominations.create({
        data: {
          training_id: training.id,
          employee_id: employeeId,
          nominated_by: nominatedBy,
          status: 'nominated',
        },
      }));
    }
    return results;
  }),

  removeNomination: async (db, companyId, trainingId, empId, managerEmployeeId = null, isHR = false) => {
    const training = await db.trainings.findFirst({ where: { id: trainingId, company_id: companyId, deleted_at: null } });
    if (!training) throw new Error('NOT_FOUND');
    const employee = await db.employees.findFirst({ where: { id: empId, company_id: companyId, deleted_at: null }, select: { id: true } });
    if (!employee) throw new Error('NOT_FOUND');
    const scope = await getTrainingManagerScope(db, companyId, managerEmployeeId, isHR);
    if (!isHR && !scope.employeeIds.includes(empId)) throw new Error('NOT_FOUND');
    return db.training_nominations.deleteMany({
      where: { training_id: training.id, employee_id: employee.id },
    });
  },

  markAttendance: async (db, companyId, trainingId, records = [], managerEmployeeId = null, isHR = false) => db.$transaction(async (tx) => {
    if (!Array.isArray(records) || records.length === 0) throw new Error('ATTENDANCE_RECORDS_REQUIRED');
    if (records.some((record) => !record || typeof record.employeeId !== 'string' || typeof record.attended !== 'boolean')) {
      throw new Error('INVALID_ATTENDANCE_RECORD');
    }
    const employeeIds = records.map((record) => record.employeeId);
    const uniqueEmployeeIds = [...new Set(employeeIds)];
    if (uniqueEmployeeIds.length !== records.length) throw new Error('DUPLICATE_ATTENDANCE_RECORD');

    const training = await tx.trainings.findFirst({
      where: { id: trainingId, company_id: companyId, deleted_at: null },
      select: { id: true },
    });
    if (!training) throw new Error('NOT_FOUND');

    const employees = uniqueEmployeeIds.length ? await tx.employees.findMany({
      where: { id: { in: uniqueEmployeeIds }, company_id: companyId, deleted_at: null },
      select: { id: true },
    }) : [];
    if (employees.length !== uniqueEmployeeIds.length) throw new Error('NOT_FOUND');
    const scope = await getTrainingManagerScope(tx, companyId, managerEmployeeId, isHR);
    if (!isHR && uniqueEmployeeIds.some((employeeId) => !scope.employeeIds.includes(employeeId))) {
      throw new Error('NOT_FOUND');
    }

    const nominations = await tx.training_nominations.findMany({
      where: { training_id: training.id, employee_id: { in: uniqueEmployeeIds } },
      select: { employee_id: true },
    });
    if (new Set(nominations.map((row) => row.employee_id)).size !== uniqueEmployeeIds.length) {
      throw new Error('NOT_NOMINATED');
    }

    const results = [];
    for (const record of records) {
      const existing = await tx.training_attendance.findFirst({
        where: { training_id: training.id, employee_id: record.employeeId },
        select: { id: true },
      });
      const hoursAttended = record.hoursAttended == null || record.hoursAttended === ''
        ? null
        : Number(record.hoursAttended);
      if (hoursAttended !== null && (!Number.isFinite(hoursAttended) || hoursAttended < 0)) {
        throw new Error('INVALID_ATTENDANCE_RECORD');
      }
      const data = {
        attended: record.attended,
        hours_attended: hoursAttended,
        marked_at: new Date(),
      };

      if (existing) {
        const updated = await tx.training_attendance.updateMany({
          where: { id: existing.id, training_id: training.id, employee_id: record.employeeId },
          data,
        });
        if (updated.count !== 1) throw new Error('NOT_FOUND');
        results.push(await tx.training_attendance.findFirst({
          where: { id: existing.id, training_id: training.id, employee_id: record.employeeId },
        }));
      } else {
        results.push(await tx.training_attendance.create({
          data: { training_id: training.id, employee_id: record.employeeId, ...data },
        }));
      }
    }

    const completed = await tx.trainings.updateMany({
      where: { id: training.id, company_id: companyId, deleted_at: null },
      data: { status: 'completed' },
    });
    if (completed.count !== 1) throw new Error('NOT_FOUND');
    return results;
  }),

  submitFeedback: async (db, companyId, trainingId, employeeId, data) => {
    if (!employeeId) throw new Error('NOT_FOUND');
    return db.$transaction(async (tx) => {
      const training = await tx.trainings.findFirst({
        where: { id: trainingId, company_id: companyId, deleted_at: null },
        select: { id: true },
      });
      if (!training) throw new Error('NOT_FOUND');
      const employee = await tx.employees.findFirst({
        where: { id: employeeId, company_id: companyId, deleted_at: null },
        select: { id: true },
      });
      if (!employee) throw new Error('NOT_FOUND');

      const nomination = await tx.training_nominations.findFirst({
        where: { training_id: training.id, employee_id: employee.id },
        select: { id: true },
      });
      if (!nomination) throw new Error('NOT_NOMINATED');
      const attendance = await tx.training_attendance.findFirst({
        where: { training_id: training.id, employee_id: employee.id, attended: true },
        select: { id: true },
      });
      if (!attendance) throw new Error('ATTENDANCE_REQUIRED');

      const existing = await tx.training_feedback.findFirst({
        where: { training_id: training.id, employee_id: employee.id },
        select: { id: true },
      });
      const payload = {
        content_rating: data.contentRating ? parseInt(data.contentRating) : null,
        trainer_rating: data.trainerRating ? parseInt(data.trainerRating) : null,
        venue_rating: data.venueRating ? parseInt(data.venueRating) : null,
        overall_rating: data.overallRating ? parseInt(data.overallRating) : null,
        comments: data.comments || null,
      };
      if (existing) {
        const updated = await tx.training_feedback.updateMany({
          where: { id: existing.id, training_id: training.id, employee_id: employee.id },
          data: payload,
        });
        if (updated.count !== 1) throw new Error('NOT_FOUND');
        return tx.training_feedback.findFirst({
          where: { id: existing.id, training_id: training.id, employee_id: employee.id },
        });
      }
      return tx.training_feedback.create({
        data: { training_id: training.id, employee_id: employee.id, ...payload },
      });
    });
  },

  myTrainings: async (db, companyId, employeeId) => {
    if (!employeeId) throw new Error('NOT_FOUND');
    const employee = await db.employees.findFirst({ where: { id: employeeId, company_id: companyId, deleted_at: null }, select: { id: true } });
    if (!employee) throw new Error('NOT_FOUND');
    const nominations = await db.training_nominations.findMany({
      where: {
        employee_id: employee.id,
        training: { company_id: companyId, deleted_at: null },
      },
      include: { training: true },
    });
    return nominations.map(n => ({ ...n.training, nominationStatus: n.status }));
  },
};

module.exports = trainingService;

