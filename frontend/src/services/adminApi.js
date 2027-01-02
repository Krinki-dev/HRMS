import api from './api';

export const adminApi = {

  getStats: () =>
    api.get('/platform/admin/stats').then(r => r.data),

  getModuleCapabilities: () =>
    api.get('/platform/admin/module-capabilities').then(r => r.data),

  listPlatformAuditLogs: (params = {}) =>
    api.get('/platform/admin/audit-logs', { params }).then(r => r.data),

  listProvisioningQueue: (params = {}) =>
    api.get('/platform/admin/provisioning-queue', { params }).then(r => r.data),

  listOperationalCompanyMappingQueue: (params = {}) =>
    api.get('/platform/admin/identity-mapping-queue', { params }).then(r => r.data),

  retryProvisioning: (id, reason) =>
    api.post(`/platform/admin/provisioning-queue/${id}/retry`, { reason }).then(r => r.data),

  getPlanCatalog: () =>
    api.get('/platform/admin/plans').then(r => r.data),

  listTenants: (params = {}) =>
    api.get('/platform/admin/tenants', { params }).then(r => r.data),

  getTenant: (id) =>
    api.get(`/platform/admin/tenants/${id}`).then(r => r.data),

  listOperationalCompanyCandidates: (id) =>
    api.get(`/platform/admin/tenants/${id}/operational-company-candidates`).then(r => r.data),

  mapOperationalCompany: (id, data) =>
    api.post(`/platform/admin/tenants/${id}/operational-company-mapping`, data).then(r => r.data),

  getTenantMigrationPreview: (id) =>
    api.get(`/platform/admin/tenants/${id}/migration-preview`).then(r => r.data),

  getTenantMigrationHistory: (id) =>
    api.get(`/platform/admin/tenants/${id}/migration-history`).then(r => r.data),

  listBackupRetentionHolds: (id) =>
    api.get(`/platform/admin/backup-retention/${id}/holds`).then(r => r.data),

  placeBackupRetentionHold: (id, data) =>
    api.post(`/platform/admin/backup-retention/${id}/holds`, data).then(r => r.data),

  releaseBackupRetentionHold: (id, holdId, data) =>
    api.post(`/platform/admin/backup-retention/${id}/holds/${holdId}/release`, data).then(r => r.data),

  updateTenant: (id, data) =>
    api.put(`/platform/admin/tenants/${id}`, data).then(r => r.data),

  getTenantDomainVerification: (id) =>
    api.get(`/platform/admin/tenants/${id}/domain-verification`).then(r => r.data),

  verifyTenantDomain: (id) =>
    api.post(`/platform/admin/tenants/${id}/domain-verification`).then(r => r.data),

  provisionTenantCloudflareDns: (id) =>
    api.post(`/platform/admin/tenants/${id}/domain-verification/cloudflare`).then(r => r.data),

  suspendTenant: (id, reason = '') =>
    api.post(`/platform/admin/tenants/${id}/suspend`, { reason }).then(r => r.data),

  activateTenant: (id) =>
    api.post(`/platform/admin/tenants/${id}/activate`).then(r => r.data),

  getDeleteReadiness: (id) =>
    api.get(`/platform/admin/tenants/${id}/deletion-readiness`).then(r => r.data),

  deleteTenant: (id) =>
    api.delete(`/platform/admin/tenants/${id}`).then(r => r.data),

  deleteTenantPermanent: (id, { password, reason, confirmExternalDelete, backupConfig }) =>
    api.post(`/platform/admin/tenants/${id}/delete-permanent`, { password, reason, confirmExternalDelete, backupConfig }).then(r => r.data),

  getModules: (id) =>
    api.get(`/platform/admin/tenants/${id}/modules`).then(r => r.data),

  updateModules: (id, modules) =>
    api.put(`/platform/admin/tenants/${id}/modules`, { modules }).then(r => r.data),

  listOperationalCompanies: (id) =>
    api.get(`/platform/admin/tenants/${id}/operational-companies`).then(r => r.data),

  getNotifications: (id, companyId) =>
    api.get(`/platform/admin/tenants/${id}/notifications`, { params: { companyId } }).then(r => r.data),

  saveNotifications: (id, data) =>
    api.put(`/platform/admin/tenants/${id}/notifications`, data).then(r => r.data),

  testEmail: (id, toEmail, companyId) =>
    api.post(`/platform/admin/tenants/${id}/notifications/test`, { type: 'email', toEmail, companyId }).then(r => r.data),

  getCompanyDocumentReviewQueue: () =>
    api.get('/platform/company-documents/review-queue').then(r => r.data),

  getCompanyDocumentReviewDownload: (id) =>
    api.get(`/platform/company-documents/${id}/review-download`).then(r => r.data),

  getCompanyDocumentReviews: (id) =>
    api.get(`/platform/company-documents/${id}/reviews`).then(r => r.data),

  reviewCompanyDocument: (id, data) =>
    api.patch(`/platform/company-documents/${id}/review`, data).then(r => r.data),

};

export const notificationSettingsApi = {

  get: () =>
    api.get('/config/notifications/notifications').then(r => r.data),

  save: (data) =>
    api.put('/config/notifications/notifications', data).then(r => r.data),

  testEmail: (toEmail) =>
    api.post('/config/notifications/notifications/test-email', { toEmail }).then(r => r.data),

  testSms: (toPhone) =>
    api.post('/config/notifications/notifications/test-sms', { toPhone }).then(r => r.data),

};

