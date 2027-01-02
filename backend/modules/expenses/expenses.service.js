'use strict';

const { validateExpenseReceiptObjectKey } = require('./expenseReceiptValidation');
const { resolveEmployeeDataScope } = require('../../shared/utils/employeeDataScope');

async function assertActiveCompanyApprover(tx, companyId, approverId) {
  if (!approverId) throw new Error('NOT_FOUND');
  const approver = await tx.users.findFirst({
    where: { id: approverId, company_id: companyId, is_active: true, deleted_at: null },
    select: { id: true },
  });
  if (!approver) throw new Error('NOT_FOUND');
}

async function findCompanyExpenseClaim(db, claimId, companyId) {
  // Resolve and verify the direct company/employee ownership pair before loading
  // the claim and its potentially sensitive items.
  const rows = await db.$queryRaw`
    SELECT ec.id, ec.company_id, ec.employee_id
    FROM expense_claims AS ec
    INNER JOIN employees AS e ON e.id = ec.employee_id AND e.company_id = ec.company_id
    WHERE ec.id = ${claimId}
      AND ec.company_id = ${companyId}
      AND e.deleted_at IS NULL
    LIMIT 1
  `;
  return rows[0] || null;
}

const expensesService = {

  listClaims: async (db, employeeId, companyId, { status, mine, excludeEmployeeId } = {}, actor = {}) => {
    const scope = await resolveEmployeeDataScope(db, companyId, { ...actor, employeeId: actor.employeeId || employeeId });
    const companyEmployees = await db.employees.findMany({
      where: { company_id: companyId, deleted_at: null, ...(scope.isHR ? {} : { id: { in: scope.employeeIds } }) },
      select: { id: true, first_name: true, last_name: true, employee_code: true, department_id: true },
    });
    const allowedIds = companyEmployees.map((employee) => employee.id);
    if (mine && (!employeeId || !allowedIds.includes(employeeId))) return [];
    const visibleIds = mine ? [employeeId] : allowedIds.filter((id) => !excludeEmployeeId || id !== excludeEmployeeId);
    if (!visibleIds.length) return [];
    const where = { company_id: companyId, employee_id: { in: visibleIds } };
    if (status) where.status = status;
    const claims = await db.expense_claims.findMany({ where, include: { items: true }, orderBy: { created_at: 'desc' } });
    const empMap = Object.fromEntries(companyEmployees.map((employee) => [employee.id, employee]));
    return claims.map((claim) => ({ ...claim, employee: empMap[claim.employee_id] || null }));
  },

  pendingApprovals: async (db, companyId, actor = {}) => {
    const scope = await resolveEmployeeDataScope(db, companyId, actor);
    return expensesService.listClaims(db, actor.employeeId || null, companyId, {
      status: 'pending',
      excludeEmployeeId: scope.isHR ? null : actor.employeeId,
    }, actor);
  },

  getClaim: async (db, id, employeeId, companyId, actor = {}) => {
    const ownership = await findCompanyExpenseClaim(db, id, companyId);
    if (!ownership) throw new Error('NOT_FOUND');
    const scope = await resolveEmployeeDataScope(db, companyId, { ...actor, employeeId: actor.employeeId || employeeId });
    if (!scope.isHR && !scope.employeeIds.includes(ownership.employee_id)) throw new Error('NOT_FOUND');
    const claim = await db.expense_claims.findFirst({
      where: { id, company_id: companyId, employee_id: ownership.employee_id },
      include: { items: true },
    });
    if (!claim) throw new Error('NOT_FOUND');
    return claim;
  },

  createClaim: async (db, employeeId, companyId, data) => {
    const employee = await db.employees.findFirst({
      where: { id: employeeId, company_id: companyId, deleted_at: null },
      select: { id: true },
    });
    if (!employee) throw new Error('NOT_FOUND');
    if (!data.items?.length) throw new Error('NO_ITEMS');

    const receiptItems = data.items.filter((item) => item.receiptUrl);
    if (receiptItems.length) {
      const minio = require('../../shared/utils/minio');
      for (const item of receiptItems) {
        if (!validateExpenseReceiptObjectKey(companyId, item.receiptUrl)) {
          throw new Error('INVALID_RECEIPT_REFERENCE');
        }
        try {
          await minio.minioClient.statObject(minio.BUCKET_NAME, item.receiptUrl);
        } catch (error) {
          if (['NotFound', 'NoSuchKey'].includes(error.code)) throw new Error('INVALID_RECEIPT_REFERENCE');
          throw new Error('FILE_STORAGE_NOT_CONFIGURED');
        }
      }
    }

    const items = data.items.map((item) => ({
      category: item.category,
      description: item.description || null,
      expense_date: new Date(item.expenseDate),
      amount: parseInt(item.amount),
      receipt_url: item.receiptUrl || null,
    }));

    const categories = [...new Set(items.map((item) => item.category))];
    const activePolicies = await db.expense_policies.findMany({
      where: { company_id: companyId, is_active: true, category: { in: categories } },
    });
    for (const item of items) {
      for (const policy of activePolicies.filter((candidate) => candidate.category === item.category)) {
        if (policy.max_amount != null && item.amount > policy.max_amount) {
          throw new Error('POLICY_MAX_AMOUNT_EXCEEDED');
        }
        if (policy.receipt_required_above != null
          && item.amount > policy.receipt_required_above
          && !item.receipt_url) {
          throw new Error('POLICY_RECEIPT_REQUIRED');
        }
      }
    }

    const total = items.reduce((sum, item) => sum + item.amount, 0);

    return db.expense_claims.create({
      data: {
        company_id: companyId,
        employee_id: employee.id,
        total_amount: total,
        status: 'pending',
        notes: data.notes || null,
        items: { create: items },
      },
      include: { items: true },
    });
  },

  approveClaim: async (db, companyId, claimId, approverId, { approveItems, notes } = {}) => {
    return db.$transaction(async (tx) => {
      await assertActiveCompanyApprover(tx, companyId, approverId);
      const ownership = await findCompanyExpenseClaim(tx, claimId, companyId);
      if (!ownership) throw new Error('NOT_FOUND');
      const claim = await tx.expense_claims.findFirst({
        where: { id: claimId, company_id: companyId, employee_id: ownership.employee_id },
        include: { items: true },
      });
      if (!claim) throw new Error('NOT_FOUND');
      if (claim.status !== 'pending') throw new Error('CLAIM_NOT_PENDING');

      let approvedAmount = 0;
      if (approveItems?.length) {
        const itemIds = approveItems.map((item) => item.itemId);
        const uniqueItemIds = [...new Set(itemIds)];
        if (uniqueItemIds.length !== itemIds.length) throw new Error('ITEM_NOT_FOUND');

        // Validate the complete caller-supplied set before any write. A mixed
        // valid/foreign list must not leave a partial decision behind.
        const ownedItems = await tx.expense_items.findMany({
          where: { id: { in: uniqueItemIds }, claim_id: claimId },
          select: { id: true, amount: true },
        });
        if (ownedItems.length !== uniqueItemIds.length) throw new Error('ITEM_NOT_FOUND');

        const ownedItemsById = new Map(ownedItems.map((ownedItem) => [ownedItem.id, ownedItem]));
        const validatedAmounts = new Map();
        for (const item of approveItems) {
          if (!item.approved) continue;
          const rawAmount = item.approvedAmount;
          const parsedAmount = typeof rawAmount === 'number'
            ? rawAmount
            : (typeof rawAmount === 'string' && /^\d+$/.test(rawAmount.trim()) ? Number(rawAmount.trim()) : NaN);
          if (!Number.isSafeInteger(parsedAmount) || parsedAmount < 0) {
            throw new Error('INVALID_APPROVED_AMOUNT');
          }
          if (parsedAmount > ownedItemsById.get(item.itemId).amount) {
            throw new Error('APPROVED_AMOUNT_EXCEEDS_REQUESTED');
          }
          validatedAmounts.set(item.itemId, parsedAmount);
        }

        for (const item of approveItems) {
          const approvedItemAmount = item.approved ? validatedAmounts.get(item.itemId) : 0;
          const updated = await tx.expense_items.updateMany({
            where: { id: item.itemId, claim_id: claimId },
            data: {
              is_approved: item.approved,
              approved_amount: approvedItemAmount,
              rejection_reason: item.approved ? null : (item.reason || null),
            },
          });
          if (updated.count !== 1) throw new Error('ITEM_NOT_FOUND');
          if (item.approved) approvedAmount += approvedItemAmount;
        }
      } else {
        approvedAmount = claim.total_amount;
        await tx.expense_items.updateMany({
          where: { claim_id: claimId },
          data: { is_approved: true },
        });
      }

      // Bind the state transition to the exact employee/company ownership
      // observed above and prevent stale/concurrent approvals.
      const claimed = await tx.expense_claims.updateMany({
        where: { id: claimId, company_id: companyId, employee_id: ownership.employee_id, status: 'pending' },
        data: {
          status: 'approved',
          approved_amount: approvedAmount,
          approved_by: approverId,
          approved_at: new Date(),
          notes: notes || claim.notes,
        },
      });
      if (claimed.count !== 1) throw new Error('CLAIM_NOT_PENDING');
      return tx.expense_claims.findFirst({
        where: { id: claimId, company_id: companyId, employee_id: ownership.employee_id },
        include: { items: true },
      });
    });
  },

  rejectClaim: async (db, companyId, claimId, approverId, { reason } = {}) => {
    return db.$transaction(async (tx) => {
      await assertActiveCompanyApprover(tx, companyId, approverId);
      const ownership = await findCompanyExpenseClaim(tx, claimId, companyId);
      if (!ownership) throw new Error('NOT_FOUND');
      const claim = await tx.expense_claims.findFirst({
        where: { id: claimId, company_id: companyId, employee_id: ownership.employee_id },
      });
      if (!claim) throw new Error('NOT_FOUND');

      const claimed = await tx.expense_claims.updateMany({
        where: { id: claimId, company_id: companyId, employee_id: ownership.employee_id, status: 'pending' },
        data: {
          status: 'rejected',
          approved_by: approverId,
          approved_at: new Date(),
          notes: reason || null,
        },
      });
      if (claimed.count !== 1) throw new Error('CLAIM_NOT_PENDING');
      return tx.expense_claims.findFirst({ where: { id: claimId, company_id: companyId, employee_id: ownership.employee_id } });
    });
  },

  deleteClaim: async (db, employeeId, companyId, claimId) => {
    return db.$transaction(async (tx) => {
      const employee = await tx.employees.findFirst({
        where: { id: employeeId, company_id: companyId, deleted_at: null },
        select: { id: true },
      });
      if (!employee) throw new Error('NOT_FOUND');
      const claim = await tx.expense_claims.findFirst({
        where: { id: claimId, company_id: companyId, employee_id: employee.id },
      });
      if (!claim) throw new Error('NOT_FOUND');
      if (claim.status !== 'pending') throw new Error('CANNOT_DELETE');

      await tx.expense_items.deleteMany({ where: { claim_id: claim.id } });
      const deleted = await tx.expense_claims.deleteMany({
        where: { id: claim.id, company_id: companyId, employee_id: employee.id, status: 'pending' },
      });
      if (deleted.count !== 1) throw new Error('CANNOT_DELETE');
      return { deleted: true };
    });
  },

  listPolicies: async (db, companyId) => {
    return db.expense_policies.findMany({
      where: { company_id: companyId, is_active: true },
      orderBy: { category: 'asc' },
    });
  },

  createPolicy: async (db, companyId, data) => {
    return db.expense_policies.create({
      data: {
        company_id: companyId,
        category: data.category,
        max_amount: data.maxAmount ? parseInt(data.maxAmount) : null,
        receipt_required_above: data.receiptRequiredAbove ? parseInt(data.receiptRequiredAbove) : null,
        is_active: true,
      },
    });
  },

  updatePolicy: async (db, companyId, id, data) => {
    return db.$transaction(async (tx) => {
      const policy = await tx.expense_policies.findFirst({ where: { id, company_id: companyId } });
      if (!policy) throw new Error('NOT_FOUND');
      const updated = await tx.expense_policies.updateMany({
        where: { id: policy.id, company_id: companyId },
        data: {
          max_amount: data.maxAmount != null ? parseInt(data.maxAmount) : policy.max_amount,
          receipt_required_above: data.receiptRequiredAbove != null ? parseInt(data.receiptRequiredAbove) : policy.receipt_required_above,
          is_active: data.isActive ?? policy.is_active,
        },
      });
      if (updated.count !== 1) throw new Error('NOT_FOUND');
      return tx.expense_policies.findFirst({ where: { id: policy.id, company_id: companyId } });
    }, { isolationLevel: 'Serializable' });
  },

  getReceiptUrl: async (db, companyId, claimId, itemId, actor = {}) => {
    const ownership = await findCompanyExpenseClaim(db, claimId, companyId);
    if (!ownership) throw new Error('NOT_FOUND');
    const scope = await resolveEmployeeDataScope(db, companyId, actor);
    if (!scope.isHR && !scope.employeeIds.includes(ownership.employee_id)) throw new Error('NOT_FOUND');
    const item = await db.expense_items.findFirst({
      where: { id: itemId, claim_id: claimId },
      select: { receipt_url: true },
    });
    if (!item?.receipt_url || !validateExpenseReceiptObjectKey(companyId, item.receipt_url)) throw new Error('NOT_FOUND');
    const minio = require('../../shared/utils/minio');
    try {
      await minio.minioClient.statObject(minio.BUCKET_NAME, item.receipt_url);
    } catch (error) {
      if (['NotFound', 'NoSuchKey'].includes(error.code)) throw new Error('NOT_FOUND');
      throw new Error('FILE_STORAGE_NOT_CONFIGURED');
    }
    const expiresInSeconds = 300;
    try {
      const url = await minio.getPresignedUrl(item.receipt_url, expiresInSeconds);
      return { url, expiresInSeconds };
    } catch {
      throw new Error('FILE_STORAGE_NOT_CONFIGURED');
    }
  },

  uploadReceipt: async (db, companyId, file) => {
    if (!file?.buffer) throw new Error('INVALID_RECEIPT_REFERENCE');
    try {
      const minio = require('../../shared/utils/minio');
      const extensionByMime = {
        'application/pdf': 'pdf',
        'image/jpeg': 'jpg',
        'image/png': 'png',
      };
      const extension = extensionByMime[file.mimetype];
      if (!extension) throw new Error('INVALID_RECEIPT_REFERENCE');
      const objectName = await minio.uploadFile(companyId, 'expenses', file.buffer, 'receipt.' + extension, file.mimetype);
      const expiresInSeconds = 300;
      try {
        const url = await minio.getPresignedUrl(objectName, expiresInSeconds);
        return { objectName, url, expiresInSeconds };
      } catch (error) {
        await minio.deleteFile(objectName).catch(() => {});
        throw error;
      }
    } catch (error) {
      if (error.message === 'INVALID_RECEIPT_REFERENCE') throw error;
      if (error.code === 'MODULE_NOT_FOUND' || error.message?.includes('not configured')) {
        throw new Error('FILE_STORAGE_NOT_CONFIGURED');
      }
      throw error;
    }
  },

};

module.exports = expensesService;
