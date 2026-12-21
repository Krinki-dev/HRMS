'use strict';

// Reviewed, same-Operational-schema references whose child and parent rows
// both carry an operational company identity. Keep this list explicit:
// never infer logical ownership from an *_id suffix or a table name.
const OPERATIONAL_LOGICAL_REFERENCES = Object.freeze([
  {
    id: 'employees.branch_id->branches.id',
    table: 'employees',
    childColumns: ['branch_id'],
    parentTable: 'branches',
    parentColumns: ['id'],
    parentCompanyColumn: 'company_id',
    nullable: true,
    evidence: 'Operational Prisma schema; GAP-0046 employee organizational-reference contract',
  },
  {
    id: 'employees.department_id->departments.id',
    table: 'employees',
    childColumns: ['department_id'],
    parentTable: 'departments',
    parentColumns: ['id'],
    parentCompanyColumn: 'company_id',
    nullable: true,
    evidence: 'Operational Prisma schema; GAP-0046 employee organizational-reference contract',
  },
  {
    id: 'employees.designation_id->designations.id',
    table: 'employees',
    childColumns: ['designation_id'],
    parentTable: 'designations',
    parentColumns: ['id'],
    parentCompanyColumn: 'company_id',
    nullable: true,
    evidence: 'Operational Prisma schema; GAP-0046 employee organizational-reference contract',
  },
  {
    id: 'employees.reporting_to->employees.id',
    table: 'employees',
    childColumns: ['reporting_to'],
    parentTable: 'employees',
    parentColumns: ['id'],
    parentCompanyColumn: 'company_id',
    nullable: true,
    evidence: 'Operational Prisma self-relation; same-company manager ownership rule',
  },
  {
    id: 'departments.parent_id->departments.id',
    table: 'departments',
    childColumns: ['parent_id'],
    parentTable: 'departments',
    parentColumns: ['id'],
    parentCompanyColumn: 'company_id',
    nullable: true,
    evidence: 'Operational Prisma self-relation; parent department must share company',
  },
  {
    id: 'users.employee_id->employees.id',
    table: 'users',
    childColumns: ['employee_id'],
    parentTable: 'employees',
    parentColumns: ['id'],
    parentCompanyColumn: 'company_id',
    nullable: true,
    evidence: 'Operational Prisma relation; user membership and linked employee company must agree',
  },
  {
    id: 'job_requisitions.department_id->departments.id',
    table: 'job_requisitions',
    childColumns: ['department_id'],
    parentTable: 'departments',
    parentColumns: ['id'],
    parentCompanyColumn: 'company_id',
    nullable: true,
    evidence: 'Operational reference ledger; recruitment requisition organization reference',
  },
  {
    id: 'job_requisitions.designation_id->designations.id',
    table: 'job_requisitions',
    childColumns: ['designation_id'],
    parentTable: 'designations',
    parentColumns: ['id'],
    parentCompanyColumn: 'company_id',
    nullable: true,
    evidence: 'Operational reference ledger; recruitment requisition organization reference',
  },
  {
    id: 'job_requisitions.branch_id->branches.id',
    table: 'job_requisitions',
    childColumns: ['branch_id'],
    parentTable: 'branches',
    parentColumns: ['id'],
    parentCompanyColumn: 'company_id',
    nullable: true,
    evidence: 'Operational reference ledger; recruitment requisition organization reference',
  },
  {
    id: 'trainings.trainer_employee_id->employees.id',
    table: 'trainings',
    childColumns: ['trainer_employee_id'],
    parentTable: 'employees',
    parentColumns: ['id'],
    parentCompanyColumn: 'company_id',
    nullable: true,
    evidence: 'Operational reference ledger; training trainer must be in training company',
  },
  {
    id: 'trainings.target_dept_id->departments.id',
    table: 'trainings',
    childColumns: ['target_dept_id'],
    parentTable: 'departments',
    parentColumns: ['id'],
    parentCompanyColumn: 'company_id',
    nullable: true,
    evidence: 'Operational reference ledger; target department must be in training company',
  },
  {
    id: 'assets.branch_id->branches.id',
    table: 'assets',
    childColumns: ['branch_id'],
    parentTable: 'branches',
    parentColumns: ['id'],
    parentCompanyColumn: 'company_id',
    nullable: true,
    evidence: 'Operational reference ledger; asset branch must be in asset company',
  },
]);

// Multi-parent rows need one explicit tenant anchor plus same-company checks
// for every additional parent. All identifiers and join paths are reviewed data.
const OPERATIONAL_COMPOUND_REFERENCES = Object.freeze([
  {
    id: 'employee_shifts.employee_id+shift_id',
    table: 'employee_shifts',
    scopeAlias: 'shift',
    parents: [
      { alias: 'shift', table: 'shifts', childColumns: ['shift_id'], parentColumns: ['id'], companyColumn: 'company_id', nullable: false },
      { alias: 'employee', table: 'employees', childColumns: ['employee_id'], parentColumns: ['id'], companyColumn: 'company_id', nullable: false },
    ],
    evidence: 'Operational schema; shift is the declared parent and employee is a scalar same-company reference.',
  },
  {
    id: 'leave_balances.employee_id+leave_type_id',
    table: 'leave_balances',
    scopeAlias: 'employee',
    parents: [
      { alias: 'employee', table: 'employees', childColumns: ['employee_id'], parentColumns: ['id'], companyColumn: 'company_id', nullable: false },
      { alias: 'leaveType', table: 'leave_types', childColumns: ['leave_type_id'], parentColumns: ['id'], companyColumn: 'company_id', nullable: false },
    ],
    evidence: 'Operational Prisma relations; employee and leave type must share the same company.',
  },
  {
    id: 'leave_applications.employee_id+leave_type_id',
    table: 'leave_applications',
    scopeAlias: 'employee',
    parents: [
      { alias: 'employee', table: 'employees', childColumns: ['employee_id'], parentColumns: ['id'], companyColumn: 'company_id', nullable: false },
      { alias: 'leaveType', table: 'leave_types', childColumns: ['leave_type_id'], parentColumns: ['id'], companyColumn: 'company_id', nullable: false },
    ],
    evidence: 'Operational Prisma relations; employee and leave type must share the same company.',
  },
  {
    id: 'employee_salaries.employee_id+salary_structure_id',
    table: 'employee_salaries',
    scopeAlias: 'employee',
    parents: [
      { alias: 'employee', table: 'employees', childColumns: ['employee_id'], parentColumns: ['id'], companyColumn: 'company_id', nullable: false },
      { alias: 'salaryStructure', table: 'salary_structures', childColumns: ['salary_structure_id'], parentColumns: ['id'], companyColumn: 'company_id', nullable: false },
    ],
    evidence: 'Operational Prisma relations; employee and salary structure must share the same company.',
  },
  {
    id: 'payslips.employee_id+payroll_run_id',
    table: 'payslips',
    scopeAlias: 'payrollRun',
    parents: [
      { alias: 'payrollRun', table: 'payroll_runs', childColumns: ['payroll_run_id'], parentColumns: ['id'], companyColumn: 'company_id', nullable: false },
      { alias: 'employee', table: 'employees', childColumns: ['employee_id'], parentColumns: ['id'], companyColumn: 'company_id', nullable: false },
    ],
    evidence: 'Operational Prisma relations; payslip employee and payroll run must share the same company.',
  },
  {
    id: 'payroll_bonuses.employee_id+payroll_run_id',
    table: 'payroll_bonuses',
    scopeAlias: 'payrollRun',
    parents: [
      { alias: 'payrollRun', table: 'payroll_runs', childColumns: ['payroll_run_id'], parentColumns: ['id'], companyColumn: 'company_id', nullable: false },
      { alias: 'employee', table: 'employees', childColumns: ['employee_id'], parentColumns: ['id'], companyColumn: 'company_id', nullable: false },
    ],
    evidence: 'Operational reference ledger; bonus employee and payroll run must share the same company.',
  },
  {
    id: 'leave_encashments.employee_id+leave_type_id',
    table: 'leave_encashments',
    scopeAlias: 'employee',
    parents: [
      { alias: 'employee', table: 'employees', childColumns: ['employee_id'], parentColumns: ['id'], companyColumn: 'company_id', nullable: false },
      { alias: 'leaveType', table: 'leave_types', childColumns: ['leave_type_id'], parentColumns: ['id'], companyColumn: 'company_id', nullable: false },
    ],
    evidence: 'Operational reference ledger; employee and leave type must share the same company. Payslip pairing remains deferred.',
  },
  {
    id: 'training_nominations.employee_id+training_id',
    table: 'training_nominations',
    scopeAlias: 'training',
    parents: [
      { alias: 'training', table: 'trainings', childColumns: ['training_id'], parentColumns: ['id'], companyColumn: 'company_id', nullable: false },
      { alias: 'employee', table: 'employees', childColumns: ['employee_id'], parentColumns: ['id'], companyColumn: 'company_id', nullable: false },
    ],
    evidence: 'Operational schema; training and nominated employee must share the same company.',
  },
  {
    id: 'training_attendance.employee_id+training_id',
    table: 'training_attendance',
    scopeAlias: 'training',
    parents: [
      { alias: 'training', table: 'trainings', childColumns: ['training_id'], parentColumns: ['id'], companyColumn: 'company_id', nullable: false },
      { alias: 'employee', table: 'employees', childColumns: ['employee_id'], parentColumns: ['id'], companyColumn: 'company_id', nullable: false },
    ],
    evidence: 'Operational schema; training and attendee must share the same company.',
  },
  {
    id: 'training_feedback.employee_id+training_id',
    table: 'training_feedback',
    scopeAlias: 'training',
    parents: [
      { alias: 'training', table: 'trainings', childColumns: ['training_id'], parentColumns: ['id'], companyColumn: 'company_id', nullable: false },
      { alias: 'employee', table: 'employees', childColumns: ['employee_id'], parentColumns: ['id'], companyColumn: 'company_id', nullable: false },
    ],
    evidence: 'Operational schema; training and feedback employee must share the same company.',
  },
  {
    id: 'training_certificates.employee_id+training_id',
    table: 'training_certificates',
    scopeAlias: 'training',
    parents: [
      { alias: 'training', table: 'trainings', childColumns: ['training_id'], parentColumns: ['id'], companyColumn: 'company_id', nullable: false },
      { alias: 'employee', table: 'employees', childColumns: ['employee_id'], parentColumns: ['id'], companyColumn: 'company_id', nullable: false },
    ],
    evidence: 'Schema-only/dormant certificate model; if rows exist, training and employee must share company.',
  },
  {
    id: 'asset_allocations.employee_id+asset_id',
    table: 'asset_allocations',
    scopeAlias: 'asset',
    parents: [
      { alias: 'asset', table: 'assets', childColumns: ['asset_id'], parentColumns: ['id'], companyColumn: 'company_id', nullable: false },
      { alias: 'employee', table: 'employees', childColumns: ['employee_id'], parentColumns: ['id'], companyColumn: 'company_id', nullable: false },
    ],
    evidence: 'Operational schema; allocated employee and asset must share company. Actor allocated_by remains deferred.',
  },
  {
    id: 'announcement_reads.user_id+announcement_id',
    table: 'announcement_reads',
    scopeAlias: 'announcement',
    parents: [
      { alias: 'announcement', table: 'announcements', childColumns: ['announcement_id'], parentColumns: ['id'], companyColumn: 'company_id', nullable: false },
      { alias: 'user', table: 'users', childColumns: ['user_id'], parentColumns: ['id'], companyColumn: 'company_id', nullable: false },
    ],
    evidence: 'Operational schema; announcement and reader must share company. Audience authorization remains separate.',
  },
  {
    id: 'survey_responses.employee_id+survey_id',
    table: 'survey_responses',
    scopeAlias: 'survey',
    parents: [
      { alias: 'survey', table: 'surveys', childColumns: ['survey_id'], parentColumns: ['id'], companyColumn: 'company_id', nullable: false },
      { alias: 'employee', table: 'employees', childColumns: ['employee_id'], parentColumns: ['id'], companyColumn: 'company_id', nullable: true },
    ],
    evidence: 'Schema-only/unwired survey response model; optional employee, when present, must share company.',
  },
  {
    id: 'performance_goals.employee_id+cycle_id',
    table: 'performance_goals',
    scopeAlias: 'cycle',
    parents: [
      { alias: 'cycle', table: 'appraisal_cycles', childColumns: ['cycle_id'], parentColumns: ['id'], companyColumn: 'company_id', nullable: false },
      { alias: 'employee', table: 'employees', childColumns: ['employee_id'], parentColumns: ['id'], companyColumn: 'company_id', nullable: false },
    ],
    evidence: 'Operational schema; employee and appraisal cycle must share company.',
  },
  {
    id: 'appraisals.employee_id+cycle_id',
    table: 'appraisals',
    scopeAlias: 'cycle',
    parents: [
      { alias: 'cycle', table: 'appraisal_cycles', childColumns: ['cycle_id'], parentColumns: ['id'], companyColumn: 'company_id', nullable: false },
      { alias: 'employee', table: 'employees', childColumns: ['employee_id'], parentColumns: ['id'], companyColumn: 'company_id', nullable: false },
    ],
    evidence: 'Operational schema; employee and appraisal cycle must share company.',
  },
]);

// These candidates are intentionally not queried by the same-schema checker.
// Each needs a different ownership path, actor contract, or cross-database
// authority decision. They remain explicit blockers until reviewed.
const DEFERRED_LOGICAL_REFERENCES = Object.freeze([
  { id: 'employees.central_kyc_id', table: 'employees', field: 'central_kyc_id', reason: 'Cross-database Central KYC reference; requires Central tenant plus operational company/employee binding.' },
  { id: 'departments.head_id', table: 'departments', field: 'head_id', reason: 'Scalar actor/employee semantics and active writer contract require confirmation.' },
  { id: 'employee_shifts.employee_id', table: 'employee_shifts', field: 'employee_id', reason: 'Child ownership must be resolved jointly through employee and shift, not a direct company column.' },
  { id: 'regularization_requests.employee_id', table: 'regularization_requests', field: 'employee_id', reason: 'No direct company column or declared FK; employee-root path needs dedicated manifest query.' },
  { id: 'compoff_records.employee_id', table: 'compoff_records', field: 'employee_id', reason: 'Schema-only/dormant lifecycle; owner and active path unconfirmed.' },
  { id: 'leave_balances.leave_type_id', table: 'leave_balances', field: 'leave_type_id', reason: 'Child inherits company through employee; paired employee/type ownership must be checked.' },
  { id: 'leave_applications.leave_type_id', table: 'leave_applications', field: 'leave_type_id', reason: 'Child inherits company through employee; paired employee/type ownership must be checked.' },
  { id: 'leave_encashments.employee_id/leave_type_id/payslip_id', table: 'leave_encashments', field: 'employee_id,leave_type_id,payslip_id', reason: 'Multiple scalar parents and same-company/payslip pairing require a composite logical-reference rule.' },
  { id: 'payroll_bonuses.payroll_run_id/employee_id', table: 'payroll_bonuses', field: 'payroll_run_id,employee_id', reason: 'Both scalar parents must belong to the same company and payroll run contract.' },
  { id: 'payslips.employee_id/payroll_run_id', table: 'payslips', field: 'employee_id,payroll_run_id', reason: 'Two single-column relations do not enforce employee and run company equality.' },
  { id: 'fnf_settlements.employee_id/exit_id/payslip_id', table: 'fnf_settlements', field: 'employee_id,exit_id,payslip_id', reason: 'Multiple scalar parents and dormant lifecycle require explicit ownership mapping.' },
  { id: 'interviews.interviewer_ids', table: 'interviews', field: 'interviewer_ids', reason: 'Opaque JSON/string ID collection; encoding and actor domain must be approved.' },
  { id: 'interview_feedback.interviewer_id', table: 'interview_feedback', field: 'interviewer_id', reason: 'Actor authorization must be resolved through the same-company interview assignment.' },
  { id: 'performance_goals.employee_id/appraisals.employee_id', table: 'performance_goals', field: 'employee_id', reason: 'Child inherits company through appraisal cycle; requires a multi-hop ownership query.' },
  { id: 'training_nominations/training_attendance/training_feedback/training_certificates.employee_id', table: 'training_nominations', field: 'employee_id', reason: 'Child ownership requires paired training and employee company paths; certificate lifecycle is dormant.' },
  { id: 'asset_allocations.employee_id/allocated_by', table: 'asset_allocations', field: 'employee_id,allocated_by', reason: 'Child inherits asset company; employee and actor references need separate checks.' },
  { id: 'expense_claims.employee_id/payslip_id', table: 'expense_claims', field: 'employee_id,payslip_id', reason: 'Child has no direct company column; employee ownership and optional payslip/employee pairing need dedicated query.' },
  { id: 'audit_logs.user_id/record_id', table: 'audit_logs', field: 'user_id,record_id', reason: 'Actor identity and polymorphic target require explicit entity-type/ownership contract.' },
  { id: 'announcements.audience_ids/surveys.audience_ids', table: 'announcements', field: 'audience_ids', reason: 'Opaque audience collections; encoding and referenced actor/entity types require review.' },
  { id: 'survey_responses.employee_id', table: 'survey_responses', field: 'employee_id', reason: 'Survey feature is dormant/unwired; employee ownership and product scope unconfirmed.' },
  { id: 'Central central_kyc_records.employee_id', table: 'central_kyc_records', field: 'employee_id', reason: 'Cross-database operational employee UUID; validate against tenant-resolved Operational company, not Central tenant UUID.' },
  { id: 'Central central_user_index.company_id', table: 'central_user_index', field: 'company_id', reason: 'Despite its name, this is a Central tenants.id reference and a separate identity domain.' },
  { id: 'Central company_document_reviews.document_id/tenant_id', table: 'company_document_reviews', field: 'document_id,tenant_id', reason: 'Two Central parent references must resolve to the same tenant; composite equality is not declared.' },
]);

module.exports = {
  OPERATIONAL_LOGICAL_REFERENCES,
  OPERATIONAL_COMPOUND_REFERENCES,
  DEFERRED_LOGICAL_REFERENCES,
};
