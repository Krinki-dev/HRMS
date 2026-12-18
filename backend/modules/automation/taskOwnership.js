'use strict';

async function updateCompanyTask(db, companyId, taskId, data) {
  if (!db?.automation_tasks || !companyId || !taskId) {
    throw new Error('COMPANY_CONTEXT_REQUIRED');
  }
  const result = await db.automation_tasks.updateMany({
    where: { id: taskId, company_id: companyId },
    data,
  });
  if (result.count !== 1) throw new Error('TASK_NOT_FOUND');
  return result;
}

module.exports = { updateCompanyTask };
