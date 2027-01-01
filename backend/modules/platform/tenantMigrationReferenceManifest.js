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
      { alias: 'employee', table: 'employees', childColumns: ['company_id', 'employee_id'], parentColumns: ['company_id', 'id'], companyColumn: 'company_id', nullable: false },
      { alias: 'leaveType', table: 'leave_types', childColumns: ['company_id', 'leave_type_id'], parentColumns: ['company_id', 'id'], companyColumn: 'company_id', nullable: false },
    ],
    evidence: 'Batch 228 composite Prisma/PostgreSQL FKs enforce leave_balances company_id against both the Employee and Leave Type.',
  },
  {
    id: 'leave_applications.employee_id+leave_type_id',
    table: 'leave_applications',
    scopeAlias: 'employee',
    parents: [
      { alias: 'employee', table: 'employees', childColumns: ['company_id', 'employee_id'], parentColumns: ['company_id', 'id'], companyColumn: 'company_id', nullable: false },
      { alias: 'leaveType', table: 'leave_types', childColumns: ['company_id', 'leave_type_id'], parentColumns: ['company_id', 'id'], companyColumn: 'company_id', nullable: false },
      { alias: 'policyVersion', table: 'leave_policy_versions', childColumns: ['leave_type_id', 'policy_version_id'], parentColumns: ['leave_type_id', 'id'], nullable: true },
    ],
    evidence: 'Batch 228 composite Prisma/PostgreSQL FKs bind Leave Application company/employee/type and ensure an optional policy snapshot belongs to the exact Leave Type.',
  },
  {
    id: 'employee_salaries.employee_id+salary_structure_id',
    table: 'employee_salaries',
    scopeAlias: 'employee',
    parents: [
      { alias: 'employee', table: 'employees', childColumns: ['company_id', 'employee_id'], parentColumns: ['company_id', 'id'], companyColumn: 'company_id', nullable: false },
      { alias: 'salaryStructure', table: 'salary_structures', childColumns: ['company_id', 'salary_structure_id'], parentColumns: ['company_id', 'id'], companyColumn: 'company_id', nullable: false },
    ],
    evidence: 'Batch 227 composite Prisma/PostgreSQL FKs enforce employee_salaries company_id against both the Employee and Salary Structure; cross-company assignments are rejected at the database boundary.',
  },
  {
    id: 'payslips.employee_id+payroll_run_id',
    table: 'payslips',
    scopeAlias: 'payrollRun',
    parents: [
      { alias: 'payrollRun', table: 'payroll_runs', childColumns: ['company_id', 'payroll_run_id'], parentColumns: ['company_id', 'id'], companyColumn: 'company_id', nullable: false },
      { alias: 'employee', table: 'employees', childColumns: ['company_id', 'employee_id'], parentColumns: ['company_id', 'id'], companyColumn: 'company_id', nullable: false },
    ],
    evidence: 'Batch 227 composite Prisma/PostgreSQL FKs bind each Payslip company_id to both its Payroll Run and Employee; cross-company pairs are rejected at the database boundary.',
  },
  {
    id: 'payroll_bonuses.employee_id+payroll_run_id',
    table: 'payroll_bonuses',
    scopeAlias: 'payrollRun',
    parents: [
      { alias: 'payrollRun', table: 'payroll_runs', childColumns: ['company_id', 'payroll_run_id'], parentColumns: ['company_id', 'id'], companyColumn: 'company_id', nullable: false },
      { alias: 'employee', table: 'employees', childColumns: ['company_id', 'employee_id'], parentColumns: ['company_id', 'id'], companyColumn: 'company_id', nullable: false },
    ],
    evidence: 'Batch 223 composite Prisma/PostgreSQL FKs bind bonus company_id to the same-company payroll run and employee.',
  },
  {
    id: 'leave_encashments.employee_id+leave_type_id',
    table: 'leave_encashments',
    scopeAlias: 'employee',
    parents: [
      { alias: 'employee', table: 'employees', childColumns: ['company_id', 'employee_id'], parentColumns: ['company_id', 'id'], companyColumn: 'company_id', nullable: false },
      { alias: 'leaveType', table: 'leave_types', childColumns: ['company_id', 'leave_type_id'], parentColumns: ['company_id', 'id'], companyColumn: 'company_id', nullable: false },
    ],
    evidence: 'Batch 222 composite Prisma/PostgreSQL FKs bind encashment company_id to both the same-company employee and leave type; retained as a migration inventory cross-reference check.',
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
      { alias: 'allocator', table: 'users', childColumns: ['allocated_by'], parentColumns: ['id'], companyColumn: 'company_id', nullable: true },
    ],
    evidence: 'Operational schema; allocated employee, asset and optional allocating user must share company.',
  },
  {
    id: 'shift_swap_requests.requester_employee+target_employee+requester_shift+target_shift',
    table: 'shift_swap_requests',
    scopeAlias: 'requester_employee',
    parents: [
      { alias: 'requester_employee', table: 'employees', childColumns: ['requester_employee_id'], parentColumns: ['id'], companyColumn: 'company_id', nullable: false },
      { alias: 'target_employee', table: 'employees', childColumns: ['target_employee_id'], parentColumns: ['id'], companyColumn: 'company_id', nullable: false },
      { alias: 'requester_shift', table: 'shifts', childColumns: ['requester_shift_id'], parentColumns: ['id'], companyColumn: 'company_id', nullable: false },
      { alias: 'target_shift', table: 'shifts', childColumns: ['target_shift_id'], parentColumns: ['id'], companyColumn: 'company_id', nullable: false },
    ],
    evidence: 'GAP-0073: requester, target employee, requester shift and target shift must all belong to the same Operational company.',
  },
  {
    id: 'employee_shift_overrides.employee+shift+swap_request',
    table: 'employee_shift_overrides',
    scopeAlias: 'employee',
    parents: [
      { alias: 'employee', table: 'employees', childColumns: ['employee_id'], parentColumns: ['id'], companyColumn: 'company_id', nullable: false },
      { alias: 'shift', table: 'shifts', childColumns: ['shift_id'], parentColumns: ['id'], companyColumn: 'company_id', nullable: false },
      { alias: 'swap_request', table: 'shift_swap_requests', childColumns: ['shift_swap_request_id'], parentColumns: ['id'], companyColumn: 'company_id', nullable: false },
    ],
    evidence: 'GAP-0073: one-day override employee, shift and originating swap request must all belong to the same Operational company.',
  },
  {
    id: 'announcement_reads.user_id+announcement_id',
    table: 'announcement_reads',
    scopeAlias: 'announcement',
    parents: [
      { alias: 'announcement', table: 'announcements', childColumns: ['announcement_id'], parentColumns: ['id'], companyColumn: 'company_id', nullable: false },
      { alias: 'reader_user', table: 'users', childColumns: ['user_id'], parentColumns: ['id'], companyColumn: 'company_id', nullable: false },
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
    id: 'departments.parent_id+head_id',
    table: 'departments',
    scopeAlias: 'departmentParent',
    parents: [
      { alias: 'departmentParent', table: 'departments', childColumns: ['parent_id'], parentColumns: ['id'], companyColumn: 'company_id', nullable: true },
      { alias: 'departmentHead', table: 'employees', childColumns: ['head_id'], parentColumns: ['id'], companyColumn: 'company_id', nullable: true },
    ],
    evidence: 'Department hierarchy and optional department head must remain within the same company.',
  },
  {
    id: 'compliance_files.filing_id',
    table: 'compliance_files',
    scopeAlias: 'filing',
    parents: [
      { alias: 'filing', table: 'compliance_filings', childColumns: ['filing_id'], parentColumns: ['id'], companyColumn: 'company_id', nullable: true },
    ],
    evidence: 'Compliance file metadata is company-scoped and its optional filing reference must resolve to the same company.',
  },
  {
    id: 'candidate_onboarding_invites.candidate_id+created_by',
    table: 'candidate_onboarding_invites',
    scopeAlias: 'candidate',
    parents: [
      { alias: 'candidate', table: 'candidates', childColumns: ['company_id', 'candidate_id'], parentColumns: ['company_id', 'id'], companyColumn: 'company_id', nullable: false },
      { alias: 'creator', table: 'users', childColumns: ['created_by'], parentColumns: ['id'], companyColumn: 'company_id', nullable: false },
    ],
    evidence: 'Invite candidate and creating user must belong to the same Operational company.',
  },
  {
    id: 'audit_logs.user_id',
    table: 'audit_logs',
    scopeAlias: 'audit_actor',
    parents: [
      { alias: 'audit_actor', table: 'users', childColumns: ['user_id'], parentColumns: ['id'], companyColumn: 'company_id', nullable: true },
    ],
    evidence: 'Optional audit actor user, when present, must belong to the same company; polymorphic record_id remains deferred.',
  },
  {
    id: 'attendance.employee_id+leave_application_id',
    table: 'attendance',
    scopeAlias: 'employee',
    parents: [
      { alias: 'employee', table: 'employees', childColumns: ['employee_id'], parentColumns: ['id'], companyColumn: 'company_id', nullable: false },
    ],
    evidence: 'Attendance is employee-owned; leave_application_id requires a separate same-employee multi-hop validation before copying.',
  },
  {
    id: 'regularization_requests.employee_id',
    table: 'regularization_requests',
    scopeAlias: 'employee',
    parents: [
      { alias: 'employee', table: 'employees', childColumns: ['company_id', 'employee_id'], parentColumns: ['company_id', 'id'], companyColumn: 'company_id', nullable: false },
    ],
    evidence: 'Batch 221 composite Prisma/PostgreSQL FK binds request company_id and employee_id to the same company employee; retained as a migration inventory cross-reference check.',
  },
  {
    id: 'compoff_records.employee_id',
    table: 'compoff_records',
    scopeAlias: 'employee',
    parents: [
      { alias: 'employee', table: 'employees', childColumns: ['employee_id'], parentColumns: ['id'], companyColumn: 'company_id', nullable: false },
    ],
    evidence: 'Legacy/dormant Comp-Off rows remain attributable only through their employee; no automatic row deletion.',
  },
  {
    id: 'tds_declarations.employee_id',
    table: 'tds_declarations',
    scopeAlias: 'employee',
    parents: [
      { alias: 'employee', table: 'employees', childColumns: ['company_id', 'employee_id'], parentColumns: ['company_id', 'id'], companyColumn: 'company_id', nullable: false },
    ],
    evidence: 'Batch 224 composite Prisma/PostgreSQL FK binds TDS declaration company_id and employee_id to the same company employee; retained as a migration inventory cross-reference check.',
  },
  {
    id: 'temp_auth_tokens.user_id',
    table: 'temp_auth_tokens',
    scopeAlias: 'token_user',
    parents: [
      { alias: 'token_user', table: 'users', childColumns: ['user_id'], parentColumns: ['id'], companyColumn: 'company_id', nullable: false },
    ],
    evidence: 'Legacy temporary auth tokens are user-owned; token expiry/consumption state must be preserved or explicitly invalidated during cutover.',
  },
  {
    id: 'fnf_settlements.employee_id',
    table: 'fnf_settlements',
    scopeAlias: 'employee',
    parents: [
      { alias: 'employee', table: 'employees', childColumns: ['company_id', 'employee_id'], parentColumns: ['company_id', 'id'], companyColumn: 'company_id', nullable: false },
    ],
    evidence: 'Batch 225 composite Prisma/PostgreSQL FK binds FnF company_id and employee_id to the same company employee; Exit/employee and optional Payslip/employee pairs are enforced by separate composite FKs.',
  },
  {
    id: 'expense_claims.employee_id',
    table: 'expense_claims',
    scopeAlias: 'employee',
    parents: [
      { alias: 'employee', table: 'employees', childColumns: ['company_id', 'employee_id'], parentColumns: ['company_id', 'id'], companyColumn: 'company_id', nullable: false },
    ],
    evidence: 'Batch 226 composite Prisma/PostgreSQL FK binds expense claim company_id and employee_id to the same company employee; optional payslip/employee pairing is enforced by a separate composite FK.',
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

// Explicit employee-mediated references whose parent rows do not carry a
// direct company_id relationship to the child. The employee is the ownership
// anchor; every referenced parent must resolve to that exact same employee.
const OPERATIONAL_MULTI_HOP_REFERENCES = Object.freeze([
  {
    id: 'attendance.leave_application_id->leave_applications.employee_id',
    table: 'attendance',
    employeeColumn: 'employee_id',
    referenceColumn: 'leave_application_id',
    parentTable: 'leave_applications',
    parentKey: 'id',
    parentEmployeeColumn: 'employee_id',
    nullable: true,
    evidence: 'Operational Prisma composite relation: attendance(employee_id, leave_application_id) references leave_applications(employee_id, id).',
  },
  {
    id: 'fnf_settlements.exit_id->employee_exits.employee_id',
    table: 'fnf_settlements',
    employeeColumn: 'employee_id',
    referenceColumn: 'exit_id',
    parentTable: 'employee_exits',
    parentKey: 'id',
    parentEmployeeColumn: 'employee_id',
    nullable: false,
    evidence: 'Batch 225 composite Prisma/PostgreSQL FK enforces FnF exit_id and employee_id against employee_exits(id, employee_id).',
  },
  {
    id: 'fnf_settlements.payslip_id->payslips.employee_id',
    table: 'fnf_settlements',
    employeeColumn: 'employee_id',
    referenceColumn: 'payslip_id',
    parentTable: 'payslips',
    parentKey: 'id',
    parentEmployeeColumn: 'employee_id',
    nullable: true,
    evidence: 'Batch 225 composite Prisma/PostgreSQL FK enforces optional FnF payslip_id and employee_id against payslips(id, employee_id).',
  },
  {
    id: 'leave_encashments.payslip_id->payslips.employee_id',
    table: 'leave_encashments',
    employeeColumn: 'employee_id',
    referenceColumn: 'payslip_id',
    parentTable: 'payslips',
    parentKey: 'id',
    parentEmployeeColumn: 'employee_id',
    nullable: true,
    evidence: 'Batch 222 composite Prisma/PostgreSQL FK enforces that an optional leave-encashment payslip belongs to the same employee.'
  },
  {
    id: 'expense_claims.payslip_id->payslips.employee_id',
    table: 'expense_claims',
    employeeColumn: 'employee_id',
    referenceColumn: 'payslip_id',
    parentTable: 'payslips',
    parentKey: 'id',
    parentEmployeeColumn: 'employee_id',
    nullable: true,
    evidence: 'Batch 226 composite Prisma/PostgreSQL FK enforces optional expense-claim payslip_id and employee_id against payslips(id, employee_id).',
  },
]);

// Recruitment stores interviewer assignments as a JSON string array and feedback
// actors as scalar user IDs. These are validated against the candidate's company.
const OPERATIONAL_INTERVIEW_ACTOR_REFERENCES = Object.freeze([
  {
    id: 'interviews.interviewer_ids->users.id',
    table: 'interviews',
    actorColumn: 'interviewer_ids',
    evidence: 'Recruitment service parses a JSON array and accepts only active users belonging to the candidate company.',
  },
  {
    id: 'interview_feedback.interviewer_id->users.id+interviews.interviewer_ids',
    table: 'interview_feedback',
    actorColumn: 'interviewer_id',
    evidence: 'Recruitment service requires feedback actor to be an active same-company user assigned in the parent interview JSON array.',
  },
]);

// These candidates are intentionally not queried by the same-schema checker.
// Each needs a different ownership path, actor contract, or cross-database
// authority decision. They remain explicit blockers until reviewed.
const OPERATIONAL_ANNOUNCEMENT_AUDIENCE_REFERENCE_CHECKS = Object.freeze([
  {
    id: 'announcements.audience_ids->users.id',
    table: 'announcements',
    audienceTypeColumn: 'audience_type',
    audienceIdsColumn: 'audience_ids',
    evidence: 'notifications.service.create validates all specific recipients against active same-company users and stores JSON.stringify(userIds).',
  },
]);

const OPERATIONAL_AUDIT_RECORD_REFERENCE_TYPES = Object.freeze([
  { recordType: 'employee', table: 'employees', targetCompanyColumn: 'company_id' },
  { recordType: 'employee_lifecycle', table: 'employees', targetCompanyColumn: 'company_id' },
  { recordType: 'candidate_onboarding_documents', table: 'employees', targetCompanyColumn: 'company_id' },
  { recordType: 'candidate_documents', table: 'candidates', targetCompanyColumn: 'company_id' },
  { recordType: 'candidate_conversion', table: 'candidates', targetCompanyColumn: 'company_id' },
  { recordType: 'candidate_onboarding_invite', table: 'candidate_onboarding_invites', targetCompanyColumn: 'company_id' },
  { recordType: 'employee_document', table: 'employee_documents', employeeJoin: true },
]);

const OPERATIONAL_AUDIT_NON_RELATIONAL_RECORD_TYPES = Object.freeze([
  { recordType: 'attendance', reason: 'record_id stores a date label, not an attendance row UUID.' },
  { recordType: 'leave_balances', reason: 'record_id stores a leave year label, not a leave-balance row UUID.' },
  { recordType: 'kyc', reason: 'Current writer records the KYC action without a polymorphic record_id.' },
  { recordType: 'tenant_branch_link', reason: 'Current writer records the branch-link request without a polymorphic record_id.' },
]);

const DEFERRED_LOGICAL_REFERENCES = Object.freeze([
  { id: 'surveys.audience_ids', table: 'surveys', field: 'audience_ids', reason: 'No active survey writer/reader contract was found; retain as an explicit blocker until the dormant survey audience schema is owner-approved.' },
]);

const CENTRAL_RETAINED_REFERENCE_DISPOSITIONS = Object.freeze([
  { id: 'central_kyc_records.tenant_id', disposition: 'retain_in_central', reason: 'Central KYC rows remain in the Central database; tenant-scoped rows are validated and legacy NULL tenant_id rows are counted but never backfilled or assigned.' },
  { id: 'central_user_index.company_id', disposition: 'retain_in_central', reason: 'This column is the Central tenants.id relation; user_id is separately checked against the target Operational company.' },
  { id: 'backup_config.company_id/tenant_db_config.company_id', disposition: 'retain_in_central', reason: 'These configuration rows are Central tenant metadata and are not copied into Operational schemas; tenant existence is checked.' },
  { id: 'company_document_reviews.document_id/tenant_id', disposition: 'retain_in_central', reason: 'Both parents remain Central; the inventory checks document existence and same-tenant equality before migration.' },
  { id: 'payment_orders.invoice_id/tenant_id', disposition: 'retain_in_central', reason: 'Orders and invoices remain Central; the inventory checks invoice existence and same-tenant equality.' },
  { id: 'company_document_reviews.reviewer_id', disposition: 'retain_central_platform_actor', reason: 'Reviewer UUID is a Central platform-admin actor reference without a declared Operational-user relation; preserve unchanged in Central.' },
  { id: 'tenant_migration_jobs.requested_by_email', disposition: 'retain_central_audit_label', reason: 'Email is a non-relational audit label; preserve unchanged in the Central migration ledger.' },
  { id: 'platform_admin_audit_logs.actor_user_id/target_id', disposition: 'retain_central_audit_history', reason: 'Central platform audit actors and polymorphic targets remain in Central; no Operational copy or ID rewrite is performed.' },
  {
    id: 'shift_swap_requests.requester+target+shifts',
    table: 'shift_swap_requests',
    scopeColumn: 'company_id',
    scopeAlias: 'requesterEmployee',
    parents: [
      { alias: 'requesterEmployee', table: 'employees', childColumns: ['requester_employee_id'], parentColumns: ['id'], companyColumn: 'company_id', nullable: false },
      { alias: 'targetEmployee', table: 'employees', childColumns: ['target_employee_id'], parentColumns: ['id'], companyColumn: 'company_id', nullable: false },
      { alias: 'requesterShift', table: 'shifts', childColumns: ['requester_shift_id'], parentColumns: ['id'], companyColumn: 'company_id', nullable: false },
      { alias: 'targetShift', table: 'shifts', childColumns: ['target_shift_id'], parentColumns: ['id'], companyColumn: 'company_id', nullable: false },
    ],
    evidence: 'GAP-0073 Operational schema and additive migration: both employees and both shifts on the swap must belong to the request company.',
  },
  {
    id: 'employee_shift_overrides.employee+shift+swap_request',
    table: 'employee_shift_overrides',
    scopeAlias: 'employee',
    parents: [
      { alias: 'employee', table: 'employees', childColumns: ['employee_id'], parentColumns: ['id'], companyColumn: 'company_id', nullable: false },
      { alias: 'shift', table: 'shifts', childColumns: ['shift_id'], parentColumns: ['id'], companyColumn: 'company_id', nullable: false },
      { alias: 'swapRequest', table: 'shift_swap_requests', childColumns: ['shift_swap_request_id'], parentColumns: ['id'], companyColumn: 'company_id', nullable: false },
    ],
    evidence: 'GAP-0073 Operational schema and additive migration: date override employee, shift and source request must share the same company.',
  },
]);

const OPERATIONAL_SCOPE_DISPOSITIONS = Object.freeze([
  {
    table: 'otp_store',
    scope: 'keyed',
    key: 'tenant_company_otp_identifier',
    reason: 'OTP identifier is explicitly namespaced as tenant:<Central tenant UUID>:company:<Operational company UUID>:email:<address>; copy only the exact immutable tenant/company prefix.',
  },
  {
    table: 'pt_slabs',
    scope: 'global_reference',
    copyMode: 'seed_all_rows',
    reason: 'State-wise professional-tax statutory reference data has no tenant owner column.',
  },
  {
    table: 'lwf_rules',
    scope: 'global_reference',
    copyMode: 'seed_all_rows',
    reason: 'State-wise labour-welfare statutory reference data has no tenant owner column.',
  },
  {
    table: 'portal_urls',
    scope: 'global_reference',
    copyMode: 'seed_all_rows',
    reason: 'Portal/state URL catalog is global reference data; seed the complete catalog into each dedicated schema.',
  },
  {
    table: 'system_logs',
    scope: 'retained_shared',
    disposition: 'retain_in_shared_source',
    reason: 'Global unscoped system log stream; retain in shared source/logging rather than copy mixed-tenant records into one tenant schema.',
  },
  {
    table: 'sync_conflict_logs',
    scope: 'retained_shared',
    disposition: 'retain_in_shared_source',
    reason: 'Dormant polymorphic sync-conflict log has no tenant/entity ownership key; retain in shared source pending a dedicated sync ownership contract.',
  },
]);

module.exports = {
  OPERATIONAL_LOGICAL_REFERENCES,
  OPERATIONAL_COMPOUND_REFERENCES,
  OPERATIONAL_MULTI_HOP_REFERENCES,
  OPERATIONAL_INTERVIEW_ACTOR_REFERENCES,
  OPERATIONAL_ANNOUNCEMENT_AUDIENCE_REFERENCE_CHECKS,
  OPERATIONAL_AUDIT_RECORD_REFERENCE_TYPES,
  OPERATIONAL_AUDIT_NON_RELATIONAL_RECORD_TYPES,
  CENTRAL_RETAINED_REFERENCE_DISPOSITIONS,
  OPERATIONAL_SCOPE_DISPOSITIONS,
  DEFERRED_LOGICAL_REFERENCES,
};
