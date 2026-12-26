'use strict';

async function resolveOperationalCompanyId(tenantDb, requestedCompanyId) {
  if (requestedCompanyId) {
    const company = await tenantDb.companies.findFirst({
      where: { id: requestedCompanyId, deleted_at: null },
      select: { id: true },
    });
    if (!company) throw new Error('OPERATIONAL_COMPANY_NOT_FOUND');
    return company.id;
  }

  const companies = await tenantDb.companies.findMany({
    where: { deleted_at: null },
    select: { id: true },
    take: 2,
  });
  if (companies.length !== 1) throw new Error('OPERATIONAL_COMPANY_ID_REQUIRED');
  return companies[0].id;
}

module.exports = { resolveOperationalCompanyId };
