'use strict';

// Source-grounded capability disclosure for Platform Admin.
// "source_present" is not a module completion or runtime-verification claim.
const MODULE_CAPABILITIES = Object.freeze([
  {
    key: 'recruitment', label: 'Recruitment', availability: 'limited', completion: 'not_verified',
    surfaces: { frontend: 'source_present', api: 'mounted', database: 'schema_present', rbac: 'partial_source_controls', importExport: 'not_assessed', tests: 'not_verified', integration: 'not_verified', e2e: 'not_verified', operations: 'not_verified' },
    limitations: ['Full module lifecycle and end-to-end acceptance are not established.'],
    relatedGapIds: ['GAP-0009', 'GAP-0024', 'GAP-0104'],
  },
  {
    key: 'performance', label: 'Performance', availability: 'limited', completion: 'not_verified',
    surfaces: { frontend: 'source_present', api: 'mounted', database: 'schema_present', rbac: 'ownership_corrections_tracked', importExport: 'not_assessed', tests: 'not_verified', integration: 'not_verified', e2e: 'not_verified', operations: 'not_verified' },
    limitations: ['Full appraisal lifecycle and ownership acceptance are not established.'],
    relatedGapIds: ['GAP-0025'],
  },
  {
    key: 'training', label: 'Training', availability: 'limited', completion: 'not_verified',
    surfaces: { frontend: 'source_present', api: 'mounted', database: 'schema_present', rbac: 'ownership_corrections_tracked', importExport: 'not_assessed', tests: 'not_verified', integration: 'not_verified', e2e: 'not_verified', operations: 'not_verified' },
    limitations: ['Full assignment/completion lifecycle and ownership acceptance are not established.'],
    relatedGapIds: ['GAP-0026', 'GAP-0105'],
  },
  {
    key: 'assets', label: 'Assets', availability: 'limited', completion: 'not_verified',
    surfaces: { frontend: 'source_present', api: 'mounted', database: 'schema_present', rbac: 'ownership_corrections_tracked', importExport: 'not_assessed', tests: 'not_verified', integration: 'not_verified', e2e: 'not_verified', operations: 'not_verified' },
    limitations: ['Allocation, return and employee ownership require the separately tracked corrections.'],
    relatedGapIds: ['GAP-0027'],
  },
  {
    key: 'expenses', label: 'Expenses', availability: 'limited', completion: 'not_verified',
    surfaces: { frontend: 'source_present', api: 'mounted', database: 'schema_present', rbac: 'not_verified', importExport: 'not_assessed', tests: 'not_verified', integration: 'not_verified', e2e: 'not_verified', operations: 'not_verified' },
    limitations: ['Receipt upload security and malware-scanning requirements remain separately tracked.'],
    relatedGapIds: ['GAP-0028'],
  },
  {
    key: 'documents', label: 'Documents', availability: 'limited', completion: 'not_verified',
    surfaces: { frontend: 'source_present', api: 'partial_mounted', database: 'schema_present', rbac: 'not_verified', importExport: 'not_assessed', tests: 'not_verified', integration: 'not_verified', e2e: 'not_verified', operations: 'not_verified' },
    limitations: ['The Compliance compliance_files table is schema-only in the reviewed backend; do not advertise its filing-file workflow as active.'],
    relatedGapIds: ['GAP-0033'],
  },
  {
    key: 'reports', label: 'Reports', availability: 'limited', completion: 'not_verified',
    surfaces: { frontend: 'source_present', api: 'limited_mounted', database: 'summary_queries', rbac: 'not_verified', importExport: 'unavailable', tests: 'not_verified', integration: 'not_verified', e2e: 'not_verified', operations: 'not_verified' },
    limitations: ['Mounted reports are limited to monthly attendance and payroll summaries; temp_exports and signed temporary-file delivery are not active.'],
    relatedGapIds: [],
  },
  {
    key: 'notifications', label: 'Notifications', availability: 'limited', completion: 'not_verified',
    surfaces: { frontend: 'configuration_ui_present', api: 'configuration_routes_mounted', database: 'partial_schema_present', rbac: 'not_verified', importExport: 'not_applicable', tests: 'not_verified', integration: 'not_verified', e2e: 'not_verified', operations: 'not_verified' },
    limitations: ['Email/SMS/WhatsApp configuration and WebSocket utilities exist; announcement read-state and send APIs are not mounted.'],
    relatedGapIds: ['GAP-0085', 'GAP-0093'],
  },
  {
    key: 'communication', label: 'Announcements and Surveys', availability: 'unavailable', completion: 'not_verified',
    surfaces: { frontend: 'placeholder', api: 'not_mounted', database: 'schema_only', rbac: 'not_implemented', importExport: 'not_applicable', tests: 'not_available', integration: 'not_available', e2e: 'not_available', operations: 'not_available' },
    limitations: ['Do not present announcements or surveys as operational until company/audience-scoped APIs and response workflows are implemented.'],
    relatedGapIds: ['GAP-0093'],
  },
  {
    key: 'ess', label: 'Employee Self Service', availability: 'limited', completion: 'not_verified',
    surfaces: { frontend: 'routes_present', api: 'module_apis_present', database: 'schema_present', rbac: 'not_verified', importExport: 'not_assessed', tests: 'not_verified', integration: 'not_verified', e2e: 'not_verified', operations: 'not_verified' },
    limitations: ['Nested route and full employee journey runtime acceptance remain outstanding.'],
    relatedGapIds: ['GAP-0017', 'GAP-0019'],
  },
]);

function getModuleCapabilities() {
  return {
    generatedAt: new Date().toISOString(),
    overallCompletion: 'not_verified',
    evidenceBoundary: 'Static source inventory only; not a runtime, integration, browser or operational sign-off.',
    modules: MODULE_CAPABILITIES,
  };
}

module.exports = { MODULE_CAPABILITIES, getModuleCapabilities };
