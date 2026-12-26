const parseArr = (v) => { try { return JSON.parse(v || '[]'); } catch { return []; } };

async function requireCompanyEmployee(db, companyId, employeeId) {
  if (!employeeId) throw new Error('NOT_FOUND');
  const employee = await db.employees.findFirst({
    where: { id: employeeId, company_id: companyId, deleted_at: null },
    select: { id: true, reporting_to: true },
  });
  if (!employee) throw new Error('NOT_FOUND');
  return employee;
}

async function requireCompanyCycle(db, companyId, cycleId) {
  if (!cycleId) throw new Error('CYCLE_NOT_FOUND');
  const cycle = await db.appraisal_cycles.findFirst({ where: { id: cycleId, company_id: companyId } });
  if (!cycle) throw new Error('CYCLE_NOT_FOUND');
  return cycle;
}

async function requireManagerEmployeeScope(db, companyId, employeeId, managerEmployeeId, isHR) {
  const employee = await requireCompanyEmployee(db, companyId, employeeId);
  if (!isHR && (!managerEmployeeId || employee.reporting_to !== managerEmployeeId)) throw new Error('NOT_FOUND');
  return employee;
}

async function getScopedEmployeeIds(db, companyId, managerEmployeeId, isHR) {
  const where = { company_id: companyId, deleted_at: null };
  if (!isHR) where.reporting_to = managerEmployeeId || '__no_employee__';
  const employees = await db.employees.findMany({ where, select: { id: true } });
  return employees.map((employee) => employee.id);
}

const performanceService = {

  dashboard: async (db, companyId, managerEmployeeId = null, isHR = true) => {
    const activeCycle = await db.appraisal_cycles.findFirst({
      where: { company_id: companyId, status: 'active' },
      orderBy: { created_at: 'desc' },
    });

    if (!activeCycle) return { activeCycle: null, stats: null };

    const companyEmployeeIds = await getScopedEmployeeIds(db, companyId, managerEmployeeId, isHR);
    const [totalGoals, approvedGoals, selfDone, managerDone] = await Promise.all([
      db.performance_goals.count({ where: { cycle_id: activeCycle.id, employee_id: { in: companyEmployeeIds } } }),
      db.performance_goals.count({ where: { cycle_id: activeCycle.id, employee_id: { in: companyEmployeeIds }, status: 'approved' } }),
      db.appraisals.count({ where: { cycle_id: activeCycle.id, employee_id: { in: companyEmployeeIds }, type: 'self', status: { not: 'draft' } } }),
      db.appraisals.count({ where: { cycle_id: activeCycle.id, employee_id: { in: companyEmployeeIds }, type: 'manager', status: { not: 'draft' } } }),
    ]);

    const finalized = await db.appraisals.findMany({
      where: { cycle_id: activeCycle.id, employee_id: { in: companyEmployeeIds }, type: 'final', status: 'submitted' },
      select: { overall_rating: true },
    });
    const ratingDist = [1,2,3,4,5].map(r => ({
      rating: r,
      count:  finalized.filter(a => Math.round(a.overall_rating || 0) === r).length,
    }));

    return {
      activeCycle,
      stats: { totalGoals, approvedGoals, selfDone, managerDone, finalized: finalized.length },
      ratingDist,
    };
  },

  listCycles: async (db, companyId) => {
    return db.appraisal_cycles.findMany({
      where: { company_id: companyId },
      orderBy: { created_at: 'desc' },
    });
  },

  createCycle: async (db, companyId, data) => {
    return db.appraisal_cycles.create({
      data: {
        company_id:           companyId,
        name:                 data.name,
        period_start:         new Date(data.periodStart),
        period_end:           new Date(data.periodEnd),
        goal_setting_end:     data.goalSettingEnd      ? new Date(data.goalSettingEnd)      : null,
        self_appraisal_start: data.selfAppraisalStart  ? new Date(data.selfAppraisalStart)  : null,
        self_appraisal_end:   data.selfAppraisalEnd    ? new Date(data.selfAppraisalEnd)    : null,
        manager_review_end:   data.managerReviewEnd    ? new Date(data.managerReviewEnd)    : null,
        status:               'upcoming',
        rating_scale:         parseInt(data.ratingScale) || 5,
      },
    });
  },

  updateCycle: async (db, companyId, id, data) => {
    return db.$transaction(async (tx) => {
      const cycle = await requireCompanyCycle(tx, companyId, id);
      const updated = await tx.appraisal_cycles.updateMany({
        where: { id: cycle.id, company_id: companyId },
        data: {
          name:                 data.name                ?? cycle.name,
          goal_setting_end:     data.goalSettingEnd      ? new Date(data.goalSettingEnd)      : cycle.goal_setting_end,
          self_appraisal_start: data.selfAppraisalStart  ? new Date(data.selfAppraisalStart)  : cycle.self_appraisal_start,
          self_appraisal_end:   data.selfAppraisalEnd    ? new Date(data.selfAppraisalEnd)    : cycle.self_appraisal_end,
          manager_review_end:   data.managerReviewEnd    ? new Date(data.managerReviewEnd)    : cycle.manager_review_end,
        },
      });
      if (updated.count !== 1) throw new Error('NOT_FOUND');
      return tx.appraisal_cycles.findFirst({ where: { id: cycle.id, company_id: companyId } });
    });
  },

  activateCycle: async (db, companyId, id) => {
    return db.$transaction(async (tx) => {
      const cycle = await requireCompanyCycle(tx, companyId, id);
      await tx.appraisal_cycles.updateMany({
        where: { company_id: companyId, status: 'active' },
        data: { status: 'upcoming' },
      });
      const activated = await tx.appraisal_cycles.updateMany({
        where: { id: cycle.id, company_id: companyId },
        data: { status: 'active' },
      });
      if (activated.count !== 1) throw new Error('CYCLE_NOT_FOUND');
      return tx.appraisal_cycles.findFirst({ where: { id: cycle.id, company_id: companyId } });
    }, { isolationLevel: 'Serializable' });
  },

  closeCycle: async (db, companyId, id) => {
    const cycle = await requireCompanyCycle(db, companyId, id);
    const updated = await db.appraisal_cycles.updateMany({
      where: { id: cycle.id, company_id: companyId },
      data: { status: 'closed' },
    });
    if (updated.count !== 1) throw new Error('CYCLE_NOT_FOUND');
    return db.appraisal_cycles.findFirst({ where: { id: cycle.id, company_id: companyId } });
  },

  listMyGoals: async (db, companyId, employeeId, cycleId) => {
    await requireCompanyEmployee(db, companyId, employeeId);
    const where = { employee_id: employeeId, cycle: { company_id: companyId } };
    if (cycleId) where.cycle_id = cycleId;
    return db.performance_goals.findMany({
      where,
      include: { cycle: { select: { name: true, status: true } } },
      orderBy: { created_at: 'desc' },
    });
  },

  listTeamGoals: async (db, companyId, cycleId, managerEmployeeId = null, isHR = false) => {
    const employeeIds = await getScopedEmployeeIds(db, companyId, managerEmployeeId, isHR);
    const where = { cycle: { company_id: companyId }, employee_id: { in: employeeIds } };
    if (cycleId) where.cycle_id = cycleId;
    const goals = await db.performance_goals.findMany({
      where,
      include: {
        cycle: { select: { name: true } },
      },
      orderBy: { created_at: 'desc' },
    });

    const empIds = [...new Set(goals.map(g => g.employee_id))];
    const emps = await db.employees.findMany({
      where: { id: { in: empIds }, company_id: companyId },
      select: { id: true, first_name: true, last_name: true, employee_code: true },
    });
    const empMap = Object.fromEntries(emps.map(e => [e.id, e]));

    return goals.map(g => ({
      ...g,
      employee: empMap[g.employee_id] || null,
    }));
  },

  createGoal: async (db, companyId, employeeId, data) => {
    const newWeight = Number(data.weightage);
    if (!Number.isFinite(newWeight) || newWeight <= 0 || newWeight > 100) {
      throw new Error('INVALID_WEIGHTAGE');
    }
    return db.$transaction(async (tx) => {
      await requireCompanyEmployee(tx, companyId, employeeId);
      const cycle = await requireCompanyCycle(tx, companyId, data.cycleId);
      const lockKey = `performance-goal-weight:${companyId}:${cycle.id}:${employeeId}`;
      await tx.$queryRaw`SELECT 1::int AS locked FROM (SELECT pg_advisory_xact_lock(hashtextextended(${lockKey}, 0))) AS performance_lock`;

      const existing = await tx.performance_goals.findMany({
        where: { employee_id: employeeId, cycle_id: cycle.id },
        select: { weightage: true },
      });
      const usedWeight = existing.reduce((sum, goal) => sum + (Number(goal.weightage) || 0), 0);
      if (usedWeight + newWeight > 100) throw new Error('WEIGHTAGE_EXCEEDED');

      return tx.performance_goals.create({
        data: {
          employee_id: employeeId,
          cycle_id: cycle.id,
          title: data.title,
          description: data.description || null,
          category: data.category || 'kra',
          target: data.target || null,
          weightage: newWeight,
          target_date: data.targetDate ? new Date(data.targetDate) : null,
          status: 'draft',
        },
      });
    }, { isolationLevel: 'Serializable' });
  },

  updateGoal: async (db, companyId, employeeId, id, data) => {
    return db.$transaction(async (tx) => {
      await requireCompanyEmployee(tx, companyId, employeeId);
      const goal = await tx.performance_goals.findFirst({
        where: { id, employee_id: employeeId, cycle: { company_id: companyId } },
      });
      if (!goal) throw new Error('NOT_FOUND');
      if (goal.status === 'approved') throw new Error('CANNOT_EDIT_APPROVED');

      const nextWeight = data.weightage != null ? Number(data.weightage) : Number(goal.weightage);
      if (!Number.isFinite(nextWeight) || nextWeight <= 0 || nextWeight > 100) {
        throw new Error('INVALID_WEIGHTAGE');
      }
      const lockKey = `performance-goal-weight:${companyId}:${goal.cycle_id}:${employeeId}`;
      await tx.$queryRaw`SELECT 1::int AS locked FROM (SELECT pg_advisory_xact_lock(hashtextextended(${lockKey}, 0))) AS performance_lock`;
      const otherGoals = await tx.performance_goals.findMany({
        where: { employee_id: employeeId, cycle_id: goal.cycle_id, id: { not: goal.id } },
        select: { weightage: true },
      });
      const usedWeight = otherGoals.reduce((sum, item) => sum + (Number(item.weightage) || 0), 0);
      if (usedWeight + nextWeight > 100) throw new Error('WEIGHTAGE_EXCEEDED');

      const updated = await tx.performance_goals.updateMany({
        where: { id: goal.id, employee_id: employeeId, cycle_id: goal.cycle_id },
        data: {
          title: data.title ?? goal.title,
          description: data.description ?? goal.description,
          target: data.target ?? goal.target,
          weightage: nextWeight,
          target_date: data.targetDate ? new Date(data.targetDate) : goal.target_date,
          achievement: data.achievement != null ? parseFloat(data.achievement) : goal.achievement,
        },
      });
      if (updated.count !== 1) throw new Error('NOT_FOUND');
      return tx.performance_goals.findFirst({ where: { id: goal.id, employee_id: employeeId, cycle_id: goal.cycle_id } });
    }, { isolationLevel: 'Serializable' });
  },

  approveGoal: async (db, companyId, approverId, approverEmployeeId, isHR, id) => {
    if (id === undefined) {
      id = approverEmployeeId;
      approverEmployeeId = null;
      isHR = true;
    }
    return db.$transaction(async (tx) => {
      const approver = await tx.users.findFirst({
        where: { id: approverId, company_id: companyId, is_active: true, deleted_at: null },
        select: { id: true },
      });
      if (!approver) throw new Error('NOT_FOUND');
      const goal = await tx.performance_goals.findFirst({
        where: { id, cycle: { company_id: companyId } },
      });
      if (!goal) throw new Error('NOT_FOUND');
      await requireManagerEmployeeScope(tx, companyId, goal.employee_id, approverEmployeeId, isHR);
      const updated = await tx.performance_goals.updateMany({
        where: { id: goal.id, employee_id: goal.employee_id, cycle_id: goal.cycle_id, cycle: { company_id: companyId } },
        data: { status: 'approved', approved_by: approverId },
      });
      if (updated.count !== 1) throw new Error('NOT_FOUND');
      return tx.performance_goals.findFirst({
        where: { id: goal.id, employee_id: goal.employee_id, cycle_id: goal.cycle_id, cycle: { company_id: companyId } },
      });
    }, { isolationLevel: 'Serializable' });
  },

  deleteGoal: async (db, companyId, employeeId, id) => {
    return db.$transaction(async (tx) => {
      await requireCompanyEmployee(tx, companyId, employeeId);
      const goal = await tx.performance_goals.findFirst({
        where: { id, employee_id: employeeId, cycle: { company_id: companyId } },
      });
      if (!goal) throw new Error('NOT_FOUND');
      if (goal.status === 'approved') throw new Error('CANNOT_DELETE_APPROVED');
      const deleted = await tx.performance_goals.deleteMany({
        where: { id: goal.id, employee_id: employeeId, cycle_id: goal.cycle_id, cycle: { company_id: companyId } },
      });
      if (deleted.count !== 1) throw new Error('NOT_FOUND');
      return { deleted: true };
    }, { isolationLevel: 'Serializable' });
  },

  getMyAppraisal: async (db, companyId, employeeId, cycleId) => {
    await requireCompanyEmployee(db, companyId, employeeId);
    const cycle = cycleId
      ? await db.appraisal_cycles.findFirst({ where: { id: cycleId, company_id: companyId } })
      : await db.appraisal_cycles.findFirst({ where: { company_id: companyId, status: 'active' }, orderBy: { created_at: 'desc' } });

    if (!cycle) return { cycle: null, goals: [], selfAppraisal: null, managerAppraisal: null };

    const [goals, selfAppraisal, managerAppraisal] = await Promise.all([
      db.performance_goals.findMany({ where: { employee_id: employeeId, cycle_id: cycle.id } }),
      db.appraisals.findFirst({ where: { employee_id: employeeId, cycle_id: cycle.id, type: 'self' } }),
      db.appraisals.findFirst({ where: { employee_id: employeeId, cycle_id: cycle.id, type: 'manager' } }),
    ]);

    return {
      cycle,
      goals,
      selfAppraisal,
      managerAppraisal,
      goalRatings: selfAppraisal ? parseArr(selfAppraisal.goal_ratings) : [],
    };
  },

  getTeamAppraisals: async (db, companyId, cycleId, managerEmployeeId = null, isHR = false) => {
    const selectedCycle = cycleId
      ? await requireCompanyCycle(db, companyId, cycleId)
      : await db.appraisal_cycles.findFirst({
          where: { company_id: companyId, status: 'active' },
          orderBy: { created_at: 'desc' },
        });
    const cid = selectedCycle?.id;
    if (!cid) return [];

    const employeeIds = await getScopedEmployeeIds(db, companyId, managerEmployeeId, isHR);
    const appraisals = await db.appraisals.findMany({
      where: { cycle_id: cid, employee_id: { in: employeeIds }, cycle: { company_id: companyId } },
      orderBy: [{ employee_id: 'asc' }, { type: 'asc' }],
    });

    const empIds = [...new Set(appraisals.map(a => a.employee_id))];
    const emps   = await db.employees.findMany({
      where: { id: { in: empIds }, company_id: companyId },
      select: { id: true, first_name: true, last_name: true, employee_code: true,
                department: { select: { name: true, company_id: true } } },
    });
    const empMap = Object.fromEntries(emps.map((employee) => {
      const department = employee.department;
      if (!department) return [employee.id, employee];
      const { company_id: departmentCompanyId, ...publicDepartment } = department;
      return [employee.id, {
        ...employee,
        department: departmentCompanyId === companyId ? publicDepartment : null,
      }];
    }));

    return appraisals.map(a => ({ ...a, employee: empMap[a.employee_id] || null }));
  },

  submitSelfAppraisal: async (db, companyId, employeeId, data) => {
    return db.$transaction(async (tx) => {
      await requireCompanyEmployee(tx, companyId, employeeId);
      const cycle = await tx.appraisal_cycles.findFirst({
        where: { company_id: companyId, status: 'active' },
        orderBy: { created_at: 'desc' },
      });
      if (!cycle) throw new Error('NO_ACTIVE_CYCLE');

      const lockKey = `appraisal:${companyId}:${cycle.id}:${employeeId}:self`;
      await tx.$queryRaw`SELECT 1::int AS locked FROM (SELECT pg_advisory_xact_lock(hashtextextended(${lockKey}, 0))) AS performance_lock`;
      const payload = {
        employee_id: employeeId,
        cycle_id: cycle.id,
        type: 'self',
        goal_ratings: JSON.stringify(data.goalRatings || []),
        overall_rating: parseFloat(data.overallRating) || null,
        comments: data.comments || null,
        status: 'submitted',
        submitted_at: new Date(),
        submitted_by: employeeId,
      };
      const existing = await tx.appraisals.findFirst({
        where: { employee_id: employeeId, cycle_id: cycle.id, type: 'self' },
      });
      if (!existing) return tx.appraisals.create({ data: payload });
      const updated = await tx.appraisals.updateMany({
        where: { id: existing.id, employee_id: employeeId, cycle_id: cycle.id, type: 'self' },
        data: payload,
      });
      if (updated.count !== 1) throw new Error('APPRAISAL_SUBMISSION_CONFLICT');
      return tx.appraisals.findFirst({ where: { id: existing.id, employee_id: employeeId, cycle_id: cycle.id, type: 'self' } });
    }, { isolationLevel: 'Serializable' });
  },

  submitManagerAppraisal: async (db, companyId, managerId, managerEmployeeId, isHR, data) => {
    if (managerEmployeeId && typeof managerEmployeeId === 'object' && !Array.isArray(managerEmployeeId)) {
      data = managerEmployeeId;
      managerEmployeeId = null;
      isHR = true;
    } else if (typeof isHR !== 'boolean') {
      data = isHR || data || {};
      isHR = true;
    }
    return db.$transaction(async (tx) => {
      const manager = await tx.users.findFirst({
        where: { id: managerId, company_id: companyId, is_active: true, deleted_at: null },
        select: { id: true },
      });
      if (!manager) throw new Error('NOT_FOUND');
      await requireManagerEmployeeScope(tx, companyId, data.employeeId, managerEmployeeId, isHR);
      const cycle = await tx.appraisal_cycles.findFirst({
        where: { company_id: companyId, status: 'active' },
        orderBy: { created_at: 'desc' },
      });
      if (!cycle) throw new Error('NO_ACTIVE_CYCLE');

      const lockKey = `appraisal:${companyId}:${cycle.id}:${data.employeeId}:manager`;
      await tx.$queryRaw`SELECT 1::int AS locked FROM (SELECT pg_advisory_xact_lock(hashtextextended(${lockKey}, 0))) AS performance_lock`;
      const payload = {
        employee_id: data.employeeId,
        cycle_id: cycle.id,
        type: 'manager',
        goal_ratings: JSON.stringify(data.goalRatings || []),
        overall_rating: parseFloat(data.overallRating) || null,
        comments: data.comments || null,
        promotion_recommended: data.promotionRecommended || false,
        increment_recommended: data.incrementRecommended ? parseInt(data.incrementRecommended) : null,
        status: 'submitted',
        submitted_at: new Date(),
        submitted_by: managerId,
      };
      const existing = await tx.appraisals.findFirst({
        where: { employee_id: data.employeeId, cycle_id: cycle.id, type: 'manager' },
      });
      if (!existing) return tx.appraisals.create({ data: payload });
      const updated = await tx.appraisals.updateMany({
        where: { id: existing.id, employee_id: data.employeeId, cycle_id: cycle.id, type: 'manager' },
        data: payload,
      });
      if (updated.count !== 1) throw new Error('APPRAISAL_SUBMISSION_CONFLICT');
      return tx.appraisals.findFirst({ where: { id: existing.id, employee_id: data.employeeId, cycle_id: cycle.id, type: 'manager' } });
    }, { isolationLevel: 'Serializable' });
  },

  finalizeAppraisal: async (db, companyId, id, userId, managerEmployeeId, isHR, data = {}) => {
    if (managerEmployeeId && typeof managerEmployeeId === 'object' && !Array.isArray(managerEmployeeId)) {
      data = managerEmployeeId;
      managerEmployeeId = null;
      isHR = true;
    } else if (typeof isHR !== 'boolean') {
      data = isHR || data || {};
      isHR = true;
    }
    return db.$transaction(async (tx) => {
      const sourceAppraisal = await tx.appraisals.findFirst({
        where: { id, cycle: { company_id: companyId } },
      });
      if (!sourceAppraisal) throw new Error('NOT_FOUND');
      await requireManagerEmployeeScope(tx, companyId, sourceAppraisal.employee_id, managerEmployeeId, isHR);
      if (!['self', 'manager'].includes(sourceAppraisal.type)) throw new Error('INVALID_FINALIZATION_SOURCE');

      const finalizer = await tx.users.findFirst({
        where: { id: userId, company_id: companyId, is_active: true, deleted_at: null },
        select: { id: true },
      });
      if (!finalizer) throw new Error('NOT_FOUND');

      const lockKey = `appraisal:${companyId}:${sourceAppraisal.cycle_id}:${sourceAppraisal.employee_id}:final`;
      await tx.$queryRaw`SELECT 1::int AS locked FROM (SELECT pg_advisory_xact_lock(hashtextextended(${lockKey}, 0))) AS performance_lock`;

      const [cycle, selfAppraisal, managerAppraisal, existingFinal] = await Promise.all([
        tx.appraisal_cycles.findFirst({ where: { id: sourceAppraisal.cycle_id, company_id: companyId } }),
        tx.appraisals.findFirst({
          where: { employee_id: sourceAppraisal.employee_id, cycle_id: sourceAppraisal.cycle_id, type: 'self', status: 'submitted' },
        }),
        tx.appraisals.findFirst({
          where: { employee_id: sourceAppraisal.employee_id, cycle_id: sourceAppraisal.cycle_id, type: 'manager', status: 'submitted' },
        }),
        tx.appraisals.findFirst({
          where: { employee_id: sourceAppraisal.employee_id, cycle_id: sourceAppraisal.cycle_id, type: 'final' },
        }),
      ]);
      if (!cycle) throw new Error('NOT_FOUND');
      if (!selfAppraisal || !managerAppraisal) throw new Error('APPRAISALS_INCOMPLETE');
      if (existingFinal) throw new Error('ALREADY_FINALIZED');

      const overallRating = Number(data.overallRating);
      const ratingScale = Number(cycle.rating_scale) || 5;
      if (!Number.isFinite(overallRating) || overallRating <= 0 || overallRating > ratingScale) {
        throw new Error('INVALID_OVERALL_RATING');
      }

      return tx.appraisals.create({
        data: {
          employee_id: sourceAppraisal.employee_id,
          cycle_id: sourceAppraisal.cycle_id,
          type: 'final',
          goal_ratings: data.goalRatings
            ? JSON.stringify(data.goalRatings)
            : (managerAppraisal.goal_ratings || selfAppraisal.goal_ratings || null),
          overall_rating: overallRating,
          comments: typeof data.comments === 'string' && data.comments.trim()
            ? data.comments.trim()
            : managerAppraisal.comments,
          promotion_recommended: managerAppraisal.promotion_recommended,
          increment_recommended: managerAppraisal.increment_recommended,
          status: 'submitted',
          submitted_at: new Date(),
          submitted_by: userId,
        },
      });
    }, { isolationLevel: 'Serializable' });
  },
};

module.exports = performanceService;

