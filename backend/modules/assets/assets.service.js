const { resolveEmployeeDataScope } = require('../../shared/utils/employeeDataScope');

function normalizeFnFDeductionRequest(deductFromFnF, deductionAmount) {
  if (deductFromFnF !== true) return { requested: false, amount: null, status: 'not_requested' };
  const amount = Number(deductionAmount);
  if (!Number.isSafeInteger(amount) || amount < 1 || amount > 1000000000) throw new Error('INVALID_FNF_DEDUCTION_AMOUNT');
  return { requested: true, amount, status: 'pending' };
}

async function reviewFnFRecovery(db, companyId, assetId, allocationId, actorId, decision, reviewNote) {
  if (!['approved', 'rejected'].includes(decision)) throw new Error('INVALID_FNF_RECOVERY_DECISION');
  return db.$transaction(async (tx) => {
    const asset = await tx.assets.findFirst({ where: { id: assetId, company_id: companyId, deleted_at: null }, select: { id: true } });
    if (!asset) throw new Error('NOT_FOUND');
    const allocation = await tx.asset_allocations.findFirst({
      where: { id: allocationId, asset_id: assetId, returned_at: { not: null }, deduct_from_fnf: true,
        deduction_status: 'pending', asset: { company_id: companyId, deleted_at: null } },
    });
    if (!allocation) throw new Error('FNF_RECOVERY_NOT_PENDING');
    const employee = await tx.employees.findFirst({
      where: { id: allocation.employee_id, company_id: companyId, deleted_at: null }, select: { id: true },
    });
    if (!employee) throw new Error('NOT_FOUND');
    if (!actorId || allocation.deduction_requested_by === actorId) throw new Error('FNF_RECOVERY_SEPARATION_OF_DUTIES');
    const reviewer = await tx.users.findFirst({
      where: { id: actorId, company_id: companyId, is_active: true, deleted_at: null },
      select: { id: true },
    });
    if (!reviewer) throw new Error('NOT_FOUND');
    const exit = await tx.employee_exits.findFirst({
      where: { employee_id: employee.id, employee: { company_id: companyId, deleted_at: null } },
      orderBy: { created_at: 'desc' }, select: { id: true },
    });
    if (exit) {
      const settlement = await tx.fnf_settlements.findFirst({
        where: { company_id: companyId, exit_id: exit.id, employee_id: employee.id }, select: { id: true },
      });
      if (settlement) throw new Error('FNF_DRAFT_ALREADY_CREATED');
    }
    const updated = await tx.asset_allocations.updateMany({
      where: { id: allocation.id, asset_id: assetId, returned_at: { not: null }, deduct_from_fnf: true,
        deduction_status: 'pending', deduction_requested_by: { not: actorId } },
      data: { deduction_status: decision, deduction_reviewed_by: actorId, deduction_reviewed_at: new Date(),
        deduction_review_note: reviewNote == null ? null : String(reviewNote).trim().slice(0, 1000) || null },
    });
    if (updated.count !== 1) throw new Error('FNF_RECOVERY_NOT_PENDING');
    return tx.asset_allocations.findFirst({ where: { id: allocation.id, asset_id: assetId } });
  }, { isolationLevel: 'Serializable' });
}

const assetsService = {

  dashboard: async (db, companyId) => {
    const [total, available, allocated, underRepair] = await Promise.all([
      db.assets.count({ where: { company_id: companyId, deleted_at: null } }),
      db.assets.count({ where: { company_id: companyId, deleted_at: null, status: 'available' } }),
      db.assets.count({ where: { company_id: companyId, deleted_at: null, status: 'allocated' } }),
      db.assets.count({ where: { company_id: companyId, deleted_at: null, status: 'under_repair' } }),
    ]);

    const soon = new Date(); soon.setDate(soon.getDate() + 30);
    const warrantyExpiring = await db.assets.count({
      where: { company_id: companyId, deleted_at: null, warranty_expiry: { lte: soon, gte: new Date() } },
    });

    const byCategory = await db.assets.groupBy({
      by: ['category'],
      where: { company_id: companyId, deleted_at: null },
      _count: { id: true },
    });

    return { total, available, allocated, underRepair, warrantyExpiring, byCategory };
  },

  list: async (db, companyId, { status, category, search, cursor, limit = 30 } = {}, actor = {}) => {
    const scope = await resolveEmployeeDataScope(db, companyId, actor);
    const where = { company_id: companyId, deleted_at: null };
    if (status) where.status = status;
    if (category) where.category = category;
    if (search) where.OR = [
      { name: { contains: search } },
      { serial_number: { contains: search } },
      { brand: { contains: search } },
    ];
    const allocationWhere = { returned_at: null, ...(scope.isHR ? {} : { employee_id: { in: scope.employeeIds } }) };
    const items = await db.assets.findMany({
      where,
      include: {
        allocations: {
          where: allocationWhere,
          take: 1,
          orderBy: { created_at: 'desc' },
          select: { id: true, asset_id: true, employee_id: true, created_at: true, returned_at: true },
        },
      },
      orderBy: { created_at: 'desc' },
      take: limit + 1,
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
    });
    const empIds = items.flatMap((asset) => asset.allocations.map((allocation) => allocation.employee_id)).filter(Boolean);
    const employees = empIds.length ? await db.employees.findMany({
      where: { id: { in: empIds }, company_id: companyId, deleted_at: null },
      select: { id: true, first_name: true, last_name: true, employee_code: true },
    }) : [];
    const empMap = Object.fromEntries(employees.map((employee) => [employee.id, employee]));
    const hasMore = items.length > limit;
    const data = hasMore ? items.slice(0, -1) : items;
    return {
      data: data.map((asset) => {
        const visibleAllocations = asset.allocations.filter((allocation) => empMap[allocation.employee_id]);
        return { ...asset, allocations: visibleAllocations, currentHolder: visibleAllocations[0] ? empMap[visibleAllocations[0].employee_id] : null };
      }),
      pagination: { hasMore, cursor: hasMore ? data[data.length - 1].id : null },
    };
  },

  create: async (db, companyId, data) => db.$transaction(async (tx) => {
    const branchId = data.branchId || null;
    if (branchId) {
      const branch = await tx.branches.findFirst({
        where: { id: branchId, company_id: companyId, is_active: true, deleted_at: null },
        select: { id: true },
      });
      if (!branch) throw new Error('NOT_FOUND');
    }

    return tx.assets.create({
      data: {
        company_id:      companyId,
        name:            data.name,
        category:        data.category,
        brand:           data.brand           || null,
        model:           data.model           || null,
        serial_number:   data.serialNumber    || null,
        purchase_date:   data.purchaseDate    ? new Date(data.purchaseDate)    : null,
        purchase_price:  data.purchasePrice   ? parseInt(data.purchasePrice)   : null,
        vendor_name:     data.vendorName      || null,
        warranty_expiry: data.warrantyExpiry  ? new Date(data.warrantyExpiry)  : null,
        amc_expiry:      data.amcExpiry       ? new Date(data.amcExpiry)       : null,
        branch_id:       branchId,
        condition:       data.condition       || 'good',
        notes:           data.notes           || null,
        status:          'available',
      },
    });
  }),

  get: async (db, companyId, id, actor = {}) => {
    const scope = await resolveEmployeeDataScope(db, companyId, actor);
    const allocationQuery = scope.isHR
      ? { orderBy: { created_at: 'desc' } }
      : {
          where: { employee_id: { in: scope.employeeIds } },
          orderBy: { created_at: 'desc' },
          select: { id: true, asset_id: true, employee_id: true, created_at: true, returned_at: true },
        };
    const asset = await db.assets.findFirst({
      where: { id, company_id: companyId, deleted_at: null },
      include: { allocations: allocationQuery },
    });
    if (!asset) throw new Error('NOT_FOUND');
    const empIds = asset.allocations.map((allocation) => allocation.employee_id);
    const employees = empIds.length ? await db.employees.findMany({
      where: { id: { in: empIds }, company_id: companyId, deleted_at: null },
      select: { id: true, first_name: true, last_name: true, employee_code: true },
    }) : [];
    const empMap = Object.fromEntries(employees.map((employee) => [employee.id, employee]));
    const visibleAllocations = asset.allocations.filter((allocation) => empMap[allocation.employee_id]);
    return { ...asset, allocations: visibleAllocations.map((allocation) => ({ ...allocation, employee: empMap[allocation.employee_id] })) };
  },

  update: async (db, companyId, id, data) => {
    return db.$transaction(async (tx) => {
      const asset = await tx.assets.findFirst({
        where: { id, company_id: companyId, deleted_at: null },
      });
      if (!asset) throw new Error('NOT_FOUND');
      if (data.status !== undefined && data.status !== asset.status) {
        throw new Error('ASSET_STATUS_TRANSITION_REQUIRED');
      }
      const updated = await tx.assets.updateMany({
        where: { id: asset.id, company_id: companyId, deleted_at: null },
        data: {
          name: data.name ?? asset.name,
          brand: data.brand ?? asset.brand,
          model: data.model ?? asset.model,
          serial_number: data.serialNumber ?? asset.serial_number,
          condition: data.condition ?? asset.condition,
          warranty_expiry: data.warrantyExpiry ? new Date(data.warrantyExpiry) : asset.warranty_expiry,
          amc_expiry: data.amcExpiry ? new Date(data.amcExpiry) : asset.amc_expiry,
          notes: data.notes ?? asset.notes,
        },
      });
      if (updated.count !== 1) throw new Error('NOT_FOUND');
      return tx.assets.findFirst({ where: { id: asset.id, company_id: companyId, deleted_at: null } });
    }, { isolationLevel: 'Serializable' });
  },

  remove: async (db, companyId, id) => {
    return db.$transaction(async (tx) => {
      const asset = await tx.assets.findFirst({
        where: { id, company_id: companyId, deleted_at: null },
      });
      if (!asset) throw new Error('NOT_FOUND');
      const active = await tx.asset_allocations.findFirst({
        where: { asset_id: asset.id, returned_at: null },
        select: { id: true },
      });
      if (active) throw new Error('ASSET_ALLOCATED');
      const removed = await tx.assets.updateMany({
        where: { id: asset.id, company_id: companyId, deleted_at: null },
        data: { deleted_at: new Date() },
      });
      if (removed.count !== 1) throw new Error('NOT_FOUND');
      return { deleted: true };
    }, { isolationLevel: 'Serializable' });
  },

  allocate: async (db, companyId, assetId, { employeeId, allocatedDate, conditionAtAlloc, allocatedBy }) => {
    return db.$transaction(async (tx) => {
      const asset = await tx.assets.findFirst({
        where: { id: assetId, company_id: companyId, deleted_at: null },
      });
      if (!asset) throw new Error('NOT_FOUND');

      const lockKey = `asset-allocation:${companyId}:${assetId}`;
      await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended(${lockKey}, 0))`;

      const active = await tx.asset_allocations.findFirst({
        where: { asset_id: assetId, returned_at: null },
        select: { id: true },
      });
      if (active || asset.status !== 'available') throw new Error('ASSET_NOT_AVAILABLE');

      const employee = await tx.employees.findFirst({
        where: { id: employeeId, company_id: companyId, status: 'active', deleted_at: null },
        select: { id: true },
      });
      if (!employee) throw new Error('NOT_FOUND');
      if (allocatedBy) {
        const allocator = await tx.users.findFirst({
          where: { id: allocatedBy, company_id: companyId, is_active: true, deleted_at: null },
          select: { id: true },
        });
        if (!allocator) throw new Error('NOT_FOUND');
      }

      const alloc = await tx.asset_allocations.create({
        data: {
          asset_id: assetId,
          employee_id: employeeId,
          allocated_date: allocatedDate ? new Date(allocatedDate) : new Date(),
          condition_at_alloc: conditionAtAlloc || asset.condition,
          allocated_by: allocatedBy || null,
        },
      });

      const updatedAsset = await tx.assets.updateMany({
        where: { id: assetId, company_id: companyId, status: asset.status, deleted_at: null },
        data: { status: 'allocated' },
      });
      if (updatedAsset.count !== 1) throw new Error('ALREADY_ALLOCATED');
      return alloc;
    }, { isolationLevel: 'Serializable' });
  },

  returnAsset: async (db, companyId, assetId, { returnDate, conditionAtReturn, damageNotes, deductFromFnF, deductionAmount, actorId }) => {
    const recovery = normalizeFnFDeductionRequest(deductFromFnF, deductionAmount);
    return db.$transaction(async (tx) => {
      const asset = await tx.assets.findFirst({ where: { id: assetId, company_id: companyId, deleted_at: null } });
      if (!asset) throw new Error('NOT_FOUND');
      if (asset.status !== 'allocated') throw new Error('NOT_ALLOCATED');
      const alloc = await tx.asset_allocations.findFirst({ where: { asset_id: assetId, returned_at: null } });
      if (!alloc) throw new Error('NOT_ALLOCATED');
      const employee = await tx.employees.findFirst({
        where: { id: alloc.employee_id, company_id: companyId, deleted_at: null }, select: { id: true },
      });
      if (!employee) throw new Error('NOT_FOUND');
      if (recovery.requested) {
        if (!actorId) throw new Error('NOT_FOUND');
        const requester = await tx.users.findFirst({
          where: { id: actorId, company_id: companyId, is_active: true, deleted_at: null },
          select: { id: true },
        });
        if (!requester) throw new Error('NOT_FOUND');
      }
      if (!['good', 'fair', 'damaged', 'lost'].includes(conditionAtReturn)) throw new Error('INVALID_RETURN_CONDITION');
      const allocationUpdate = await tx.asset_allocations.updateMany({
        where: { id: alloc.id, asset_id: assetId, employee_id: employee.id, returned_at: null },
        data: {
          returned_at: returnDate ? new Date(returnDate) : new Date(),
          condition_at_return: conditionAtReturn || null,
          damage_notes: damageNotes || null,
          deduct_from_fnf: recovery.requested,
          deduction_amount: recovery.amount,
          deduction_status: recovery.status,
          deduction_requested_by: recovery.requested ? actorId : null,
          deduction_reviewed_by: null,
          deduction_reviewed_at: null,
          deduction_review_note: null,
        },
      });
      if (allocationUpdate.count !== 1) throw new Error('NOT_ALLOCATED');
      const newStatus = conditionAtReturn === 'lost' ? 'lost'
        : (conditionAtReturn === 'damaged' ? 'under_repair' : 'available');
      const assetUpdate = await tx.assets.updateMany({
        where: { id: assetId, company_id: companyId, deleted_at: null, status: 'allocated' },
        data: { status: newStatus },
      });
      if (assetUpdate.count !== 1) throw new Error('ASSET_STATE_CHANGED');
      return { returned: true, fnfRecovery: recovery.requested
        ? { status: 'pending_finance_approval', amount: recovery.amount }
        : { status: 'not_requested', amount: 0 } };
    });
  },

  listPendingFnFRecoveries: async (db, companyId) => {
    const rows = await db.asset_allocations.findMany({
      where: { returned_at: { not: null }, deduct_from_fnf: true, deduction_status: 'pending',
        asset: { company_id: companyId, deleted_at: null } },
      include: { asset: true },
      orderBy: { returned_at: 'desc' },
    });
    const employeeIds = [...new Set(rows.map((row) => row.employee_id).filter(Boolean))];
    const employees = employeeIds.length ? await db.employees.findMany({
      where: { id: { in: employeeIds }, company_id: companyId, deleted_at: null },
      select: { id: true, first_name: true, last_name: true, employee_code: true },
    }) : [];
    const employeeById = new Map(employees.map((employee) => [employee.id, employee]));
    return rows.filter((row) => row.asset && employeeById.has(row.employee_id)).map((row) => ({
      ...row,
      employee: employeeById.get(row.employee_id),
    }));
  },

  approveFnFRecovery: (db, companyId, assetId, allocationId, actorId) =>
    reviewFnFRecovery(db, companyId, assetId, allocationId, actorId, 'approved'),

  rejectFnFRecovery: (db, companyId, assetId, allocationId, actorId, reviewNote) =>
    reviewFnFRecovery(db, companyId, assetId, allocationId, actorId, 'rejected', reviewNote),

  byEmployee: async (db, companyId, employeeId, actor = {}) => {
    const scope = await resolveEmployeeDataScope(db, companyId, actor);
    if (!scope.isHR && !scope.employeeIds.includes(employeeId)) throw new Error('NOT_FOUND');
    const employee = await db.employees.findFirst({
      where: { id: employeeId, company_id: companyId, deleted_at: null },
      select: { id: true },
    });
    if (!employee) throw new Error('NOT_FOUND');
    if (scope.isHR) {
      return db.asset_allocations.findMany({
        where: { employee_id: employee.id, returned_at: null, asset: { company_id: companyId, deleted_at: null } },
        include: { asset: true },
      });
    }
    return db.asset_allocations.findMany({
      where: { employee_id: employee.id, returned_at: null, asset: { company_id: companyId, deleted_at: null } },
      select: {
        id: true,
        asset_id: true,
        employee_id: true,
        created_at: true,
        returned_at: true,
        asset: { select: { id: true, name: true, category: true, brand: true, model: true, serial_number: true, status: true } },
      },
    });
  },
};

module.exports = assetsService;
module.exports._test = { normalizeFnFDeductionRequest, reviewFnFRecovery };

