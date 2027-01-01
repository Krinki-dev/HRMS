'use strict';

// Expected owning-side Prisma relations, generated from the current checked-in
// schema declarations. Physical PostgreSQL presence/validation is checked at
// inventory time; this list is not evidence that a constraint exists.
const OPERATIONAL_PRISMA_RELATIONS = Object.freeze([
  {
    table: "branches",
    field: "company",
    foreignTable: "companies",
    childColumns: [
      "company_id"
    ],
    parentColumns: [
      "id"
    ]
  },
  {
    table: "departments",
    field: "company",
    foreignTable: "companies",
    childColumns: [
      "company_id"
    ],
    parentColumns: [
      "id"
    ]
  },
  {
    table: "departments",
    field: "parent",
    foreignTable: "departments",
    childColumns: [
      "parent_id"
    ],
    parentColumns: [
      "id"
    ]
  },
  {
    table: "designations",
    field: "company",
    foreignTable: "companies",
    childColumns: [
      "company_id"
    ],
    parentColumns: [
      "id"
    ]
  },
  {
    table: "employees",
    field: "company",
    foreignTable: "companies",
    childColumns: [
      "company_id"
    ],
    parentColumns: [
      "id"
    ]
  },
  {
    table: "employees",
    field: "branch",
    foreignTable: "branches",
    childColumns: [
      "branch_id"
    ],
    parentColumns: [
      "id"
    ]
  },
  {
    table: "employees",
    field: "department",
    foreignTable: "departments",
    childColumns: [
      "department_id"
    ],
    parentColumns: [
      "id"
    ]
  },
  {
    table: "employees",
    field: "designation",
    foreignTable: "designations",
    childColumns: [
      "designation_id"
    ],
    parentColumns: [
      "id"
    ]
  },
  {
    table: "employees",
    field: "manager",
    foreignTable: "employees",
    childColumns: [
      "reporting_to"
    ],
    parentColumns: [
      "id"
    ]
  },
  {
    table: "employee_leave_locks",
    field: "employee",
    foreignTable: "employees",
    childColumns: [
      "company_id",
      "employee_id"
    ],
    parentColumns: [
      "company_id",
      "id"
    ]
  },
  {
    table: "employee_documents",
    field: "employee",
    foreignTable: "employees",
    childColumns: [
      "employee_id"
    ],
    parentColumns: [
      "id"
    ]
  },
  {
    table: "employee_bank_accounts",
    field: "employee",
    foreignTable: "employees",
    childColumns: [
      "employee_id"
    ],
    parentColumns: [
      "id"
    ]
  },
  {
    table: "users",
    field: "company",
    foreignTable: "companies",
    childColumns: [
      "company_id"
    ],
    parentColumns: [
      "id"
    ]
  },
  {
    table: "users",
    field: "employee",
    foreignTable: "employees",
    childColumns: [
      "employee_id"
    ],
    parentColumns: [
      "id"
    ]
  },
  {
    table: "users",
    field: "role",
    foreignTable: "roles",
    childColumns: [
      "role_id"
    ],
    parentColumns: [
      "id"
    ]
  },
  {
    table: "password_resets",
    field: "user",
    foreignTable: "users",
    childColumns: [
      "user_id"
    ],
    parentColumns: [
      "id"
    ]
  },
  {
    table: "token_blacklist",
    field: "user",
    foreignTable: "users",
    childColumns: [
      "user_id"
    ],
    parentColumns: [
      "id"
    ]
  },
  {
    table: "shifts",
    field: "company",
    foreignTable: "companies",
    childColumns: [
      "company_id"
    ],
    parentColumns: [
      "id"
    ]
  },
  {
    table: "employee_shifts",
    field: "shift",
    foreignTable: "shifts",
    childColumns: [
      "shift_id"
    ],
    parentColumns: [
      "id"
    ]
  },
  {
    table: "holidays",
    field: "company",
    foreignTable: "companies",
    childColumns: [
      "company_id"
    ],
    parentColumns: [
      "id"
    ]
  },
  {
    table: "attendance",
    field: "employee",
    foreignTable: "employees",
    childColumns: [
      "employee_id"
    ],
    parentColumns: [
      "id"
    ]
  },
  {
    table: "attendance",
    field: "leave_application",
    foreignTable: "leave_applications",
    childColumns: [
      "employee_id",
      "leave_application_id"
    ],
    parentColumns: [
      "employee_id",
      "id"
    ]
  },
  {
    table: "leave_balances",
    field: "employee",
    foreignTable: "employees",
    childColumns: [
      "employee_id"
    ],
    parentColumns: [
      "id"
    ]
  },
  {
    table: "leave_balances",
    field: "leave_type",
    foreignTable: "leave_types",
    childColumns: [
      "leave_type_id"
    ],
    parentColumns: [
      "id"
    ]
  },
  {
    table: "leave_applications",
    field: "employee",
    foreignTable: "employees",
    childColumns: [
      "employee_id"
    ],
    parentColumns: [
      "id"
    ]
  },
  {
    table: "leave_applications",
    field: "leave_type",
    foreignTable: "leave_types",
    childColumns: [
      "leave_type_id"
    ],
    parentColumns: [
      "id"
    ]
  },
  {
    table: "employee_salaries",
    field: "employee",
    foreignTable: "employees",
    childColumns: [
      "employee_id"
    ],
    parentColumns: [
      "id"
    ]
  },
  {
    table: "employee_salaries",
    field: "salary_structure",
    foreignTable: "salary_structures",
    childColumns: [
      "salary_structure_id"
    ],
    parentColumns: [
      "id"
    ]
  },
  {
    table: "payslips",
    field: "payroll_run",
    foreignTable: "payroll_runs",
    childColumns: [
      "company_id",
      "payroll_run_id"
    ],
    parentColumns: [
      "company_id",
      "id"
    ]
  },
  {
    table: "payslips",
    field: "employee",
    foreignTable: "employees",
    childColumns: [
      "company_id",
      "employee_id"
    ],
    parentColumns: [
      "company_id",
      "id"
    ]
  },
  {
    table: "payroll_publication_deliveries",
    field: "payroll_run",
    foreignTable: "payroll_runs",
    childColumns: [
      "company_id",
      "payroll_run_id"
    ],
    parentColumns: [
      "company_id",
      "id"
    ]
  },
  {
    table: "payroll_publication_deliveries",
    field: "payslip",
    foreignTable: "payslips",
    childColumns: [
      "payroll_run_id",
      "payslip_id"
    ],
    parentColumns: [
      "payroll_run_id",
      "id"
    ]
  },
  {
    table: "employee_transfers",
    field: "employee",
    foreignTable: "employees",
    childColumns: [
      "employee_id"
    ],
    parentColumns: [
      "id"
    ]
  },
  {
    table: "employee_exits",
    field: "employee",
    foreignTable: "employees",
    childColumns: [
      "employee_id"
    ],
    parentColumns: [
      "id"
    ]
  },
  {
    table: "exit_checklist_items",
    field: "exit",
    foreignTable: "employee_exits",
    childColumns: [
      "exit_id"
    ],
    parentColumns: [
      "id"
    ]
  },
  {
    table: "job_postings",
    field: "requisition",
    foreignTable: "job_requisitions",
    childColumns: [
      "company_id",
      "requisition_id"
    ],
    parentColumns: [
      "company_id",
      "id"
    ]
  },
  {
    table: "candidates",
    field: "job",
    foreignTable: "job_postings",
    childColumns: [
      "company_id",
      "job_id"
    ],
    parentColumns: [
      "company_id",
      "id"
    ]
  },
  {
    table: "candidates",
    field: "converted_employee",
    foreignTable: "employees",
    childColumns: [
      "company_id",
      "converted_employee_id"
    ],
    parentColumns: [
      "company_id",
      "id"
    ]
  },
  {
    table: "candidate_onboarding_invites",
    field: "candidate",
    foreignTable: "candidates",
    childColumns: [
      "company_id",
      "candidate_id"
    ],
    parentColumns: [
      "company_id",
      "id"
    ]
  },
  {
    table: "candidate_onboarding_consents",
    field: "candidate",
    foreignTable: "candidates",
    childColumns: [
      "company_id",
      "candidate_id"
    ],
    parentColumns: [
      "company_id",
      "id"
    ]
  },
  {
    table: "candidate_onboarding_consents",
    field: "invite",
    foreignTable: "candidate_onboarding_invites",
    childColumns: [
      "company_id",
      "invite_id"
    ],
    parentColumns: [
      "company_id",
      "id"
    ]
  },
  {
    table: "candidate_documents",
    field: "candidate",
    foreignTable: "candidates",
    childColumns: [
      "company_id",
      "candidate_id"
    ],
    parentColumns: [
      "company_id",
      "id"
    ]
  },
  {
    table: "candidate_documents",
    field: "invite",
    foreignTable: "candidate_onboarding_invites",
    childColumns: [
      "company_id",
      "invite_id"
    ],
    parentColumns: [
      "company_id",
      "id"
    ]
  },
  {
    table: "candidate_documents",
    field: "employee",
    foreignTable: "employees",
    childColumns: [
      "company_id",
      "employee_id"
    ],
    parentColumns: [
      "company_id",
      "id"
    ]
  },
  {
    table: "candidate_stage_history",
    field: "candidate",
    foreignTable: "candidates",
    childColumns: [
      "candidate_id"
    ],
    parentColumns: [
      "id"
    ]
  },
  {
    table: "interviews",
    field: "candidate",
    foreignTable: "candidates",
    childColumns: [
      "candidate_id"
    ],
    parentColumns: [
      "id"
    ]
  },
  {
    table: "interview_feedback",
    field: "interview",
    foreignTable: "interviews",
    childColumns: [
      "interview_id"
    ],
    parentColumns: [
      "id"
    ]
  },
  {
    table: "offers",
    field: "candidate",
    foreignTable: "candidates",
    childColumns: [
      "candidate_id"
    ],
    parentColumns: [
      "id"
    ]
  },
  {
    table: "performance_goals",
    field: "cycle",
    foreignTable: "appraisal_cycles",
    childColumns: [
      "cycle_id"
    ],
    parentColumns: [
      "id"
    ]
  },
  {
    table: "appraisals",
    field: "cycle",
    foreignTable: "appraisal_cycles",
    childColumns: [
      "cycle_id"
    ],
    parentColumns: [
      "id"
    ]
  },
  {
    table: "training_nominations",
    field: "training",
    foreignTable: "trainings",
    childColumns: [
      "training_id"
    ],
    parentColumns: [
      "id"
    ]
  },
  {
    table: "training_attendance",
    field: "training",
    foreignTable: "trainings",
    childColumns: [
      "training_id"
    ],
    parentColumns: [
      "id"
    ]
  },
  {
    table: "training_feedback",
    field: "training",
    foreignTable: "trainings",
    childColumns: [
      "training_id"
    ],
    parentColumns: [
      "id"
    ]
  },
  {
    table: "training_certificates",
    field: "training",
    foreignTable: "trainings",
    childColumns: [
      "training_id"
    ],
    parentColumns: [
      "id"
    ]
  },
  {
    table: "asset_allocations",
    field: "asset",
    foreignTable: "assets",
    childColumns: [
      "asset_id"
    ],
    parentColumns: [
      "id"
    ]
  },
  {
    table: "expense_items",
    field: "claim",
    foreignTable: "expense_claims",
    childColumns: [
      "claim_id"
    ],
    parentColumns: [
      "id"
    ]
  },
  {
    table: "automation_logs",
    field: "task",
    foreignTable: "automation_tasks",
    childColumns: [
      "task_id"
    ],
    parentColumns: [
      "id"
    ]
  },
  {
    table: "automation_screenshots",
    field: "task",
    foreignTable: "automation_tasks",
    childColumns: [
      "task_id"
    ],
    parentColumns: [
      "id"
    ]
  },
  {
    table: "announcement_reads",
    field: "announcement",
    foreignTable: "announcements",
    childColumns: [
      "announcement_id"
    ],
    parentColumns: [
      "id"
    ]
  },
  {
    table: "survey_questions",
    field: "survey",
    foreignTable: "surveys",
    childColumns: [
      "survey_id"
    ],
    parentColumns: [
      "id"
    ]
  },
  {
    table: "survey_responses",
    field: "survey",
    foreignTable: "surveys",
    childColumns: [
      "survey_id"
    ],
    parentColumns: [
      "id"
    ]
  },
  {
    table: "employee_addresses",
    field: "employee",
    foreignTable: "employees",
    childColumns: [
      "employee_id"
    ],
    parentColumns: [
      "id"
    ]
  },
  {
    table: "employee_education",
    field: "employee",
    foreignTable: "employees",
    childColumns: [
      "employee_id"
    ],
    parentColumns: [
      "id"
    ]
  },
  {
    table: "employee_family",
    field: "employee",
    foreignTable: "employees",
    childColumns: [
      "employee_id"
    ],
    parentColumns: [
      "id"
    ]
  },
  {
    table: "employee_prev_employment",
    field: "employee",
    foreignTable: "employees",
    childColumns: [
      "employee_id"
    ],
    parentColumns: [
      "id"
    ]
  },
  {
    table: "employee_onboarding_draft",
    field: "employee",
    foreignTable: "employees",
    childColumns: [
      "employee_id"
    ],
    parentColumns: [
      "id"
    ]
  },
  {
    table: "shift_swap_requests",
    field: "company",
    foreignTable: "companies",
    childColumns: ["company_id"],
    parentColumns: ["id"]
  },
  {
    table: "shift_swap_requests",
    field: "requester_employee",
    foreignTable: "employees",
    childColumns: ["requester_employee_id"],
    parentColumns: ["id"]
  },
  {
    table: "shift_swap_requests",
    field: "target_employee",
    foreignTable: "employees",
    childColumns: ["target_employee_id"],
    parentColumns: ["id"]
  },
  {
    table: "shift_swap_requests",
    field: "requester_shift",
    foreignTable: "shifts",
    childColumns: ["requester_shift_id"],
    parentColumns: ["id"]
  },
  {
    table: "shift_swap_requests",
    field: "target_shift",
    foreignTable: "shifts",
    childColumns: ["target_shift_id"],
    parentColumns: ["id"]
  },
  {
    table: "employee_shift_overrides",
    field: "employee",
    foreignTable: "employees",
    childColumns: ["employee_id"],
    parentColumns: ["id"]
  },
  {
    table: "employee_shift_overrides",
    field: "shift",
    foreignTable: "shifts",
    childColumns: ["shift_id"],
    parentColumns: ["id"]
  },
  {
    table: "employee_shift_overrides",
    field: "swap_request",
    foreignTable: "shift_swap_requests",
    childColumns: ["shift_swap_request_id"],
    parentColumns: ["id"]
  },
  {
    table: "leave_policy_versions",
    field: "leave_type",
    foreignTable: "leave_types",
    childColumns: ["leave_type_id"],
    parentColumns: ["id"]
  },
  {
    table: "employee_photo_consents",
    field: "employee",
    foreignTable: "employees",
    childColumns: ["company_id", "employee_id"],
    parentColumns: ["company_id", "id"]
  },
  {
    table: "leave_applications",
    field: "policy_version",
    foreignTable: "leave_policy_versions",
    childColumns: ["policy_version_id"],
    parentColumns: ["id"]
  },
  {
    table: "regularization_requests",
    field: "employee",
    foreignTable: "employees",
    childColumns: ["company_id", "employee_id"],
    parentColumns: ["company_id", "id"]
  },
  {
    table: "leave_encashments",
    field: "employee",
    foreignTable: "employees",
    childColumns: ["company_id", "employee_id"],
    parentColumns: ["company_id", "id"]
  },
  {
    table: "leave_encashments",
    field: "leave_type",
    foreignTable: "leave_types",
    childColumns: ["company_id", "leave_type_id"],
    parentColumns: ["company_id", "id"]
  },
  {
    table: "leave_encashments",
    field: "payslip",
    foreignTable: "payslips",
    childColumns: ["payslip_id", "employee_id"],
    parentColumns: ["id", "employee_id"]
  },
  {
    table: "payroll_bonuses",
    field: "payroll_run",
    foreignTable: "payroll_runs",
    childColumns: ["company_id", "payroll_run_id"],
    parentColumns: ["company_id", "id"]
  },
  {
    table: "payroll_bonuses",
    field: "employee",
    foreignTable: "employees",
    childColumns: ["company_id", "employee_id"],
    parentColumns: ["company_id", "id"]
  },
  {
    table: "tds_declarations",
    field: "employee",
    foreignTable: "employees",
    childColumns: ["company_id", "employee_id"],
    parentColumns: ["company_id", "id"]
  },

  {
    table: "fnf_settlements",
    field: "employee",
    foreignTable: "employees",
    childColumns: ["company_id", "employee_id"],
    parentColumns: ["company_id", "id"]
  },
  {
    table: "fnf_settlements",
    field: "exit",
    foreignTable: "employee_exits",
    childColumns: ["exit_id", "employee_id"],
    parentColumns: ["id", "employee_id"]
  },
  {
    table: "fnf_settlements",
    field: "payslip",
    foreignTable: "payslips",
    childColumns: ["payslip_id", "employee_id"],
    parentColumns: ["id", "employee_id"]
  },

  {
    table: "expense_claims",
    field: "employee",
    foreignTable: "employees",
    childColumns: ["company_id", "employee_id"],
    parentColumns: ["company_id", "id"]
  },
  {
    table: "expense_claims",
    field: "payslip",
    foreignTable: "payslips",
    childColumns: ["payslip_id", "employee_id"],
    parentColumns: ["id", "employee_id"]
  },

  {
    table: "employee_salaries",
    field: "employee",
    foreignTable: "employees",
    childColumns: ["company_id", "employee_id"],
    parentColumns: ["company_id", "id"]
  },
  {
    table: "employee_salaries",
    field: "salary_structure",
    foreignTable: "salary_structures",
    childColumns: ["company_id", "salary_structure_id"],
    parentColumns: ["company_id", "id"]
  },

  {
    table: "leave_balances",
    field: "employee",
    foreignTable: "employees",
    childColumns: ["company_id", "employee_id"],
    parentColumns: ["company_id", "id"]
  },
  {
    table: "leave_balances",
    field: "leave_type",
    foreignTable: "leave_types",
    childColumns: ["company_id", "leave_type_id"],
    parentColumns: ["company_id", "id"]
  },
  {
    table: "leave_applications",
    field: "employee",
    foreignTable: "employees",
    childColumns: ["company_id", "employee_id"],
    parentColumns: ["company_id", "id"]
  },
  {
    table: "leave_applications",
    field: "leave_type",
    foreignTable: "leave_types",
    childColumns: ["company_id", "leave_type_id"],
    parentColumns: ["company_id", "id"]
  },
  {
    table: "leave_applications",
    field: "policy_version",
    foreignTable: "leave_policy_versions",
    childColumns: ["leave_type_id", "policy_version_id"],
    parentColumns: ["leave_type_id", "id"]
  },
  {
    table: "otp_store",
    field: "company",
    foreignTable: "companies",
    childColumns: ["company_id"],
    parentColumns: ["id"]
  },
]);

const CENTRAL_PRISMA_RELATIONS = Object.freeze([
  {
    table: "tenant_modules",
    field: "tenant",
    foreignTable: "tenants",
    childColumns: [
      "tenant_id"
    ],
    parentColumns: [
      "id"
    ]
  },
  {
    table: "central_user_index",
    field: "tenant",
    foreignTable: "tenants",
    childColumns: [
      "company_id"
    ],
    parentColumns: [
      "id"
    ]
  },
  {
    table: "tenant_branch_links",
    field: "tenant",
    foreignTable: "tenants",
    childColumns: [
      "tenant_id"
    ],
    parentColumns: [
      "id"
    ]
  },
  {
    table: "tenant_pricing_configs",
    field: "tenant",
    foreignTable: "tenants",
    childColumns: [
      "tenant_id"
    ],
    parentColumns: [
      "id"
    ]
  },
  {
    table: "invoices",
    field: "tenant",
    foreignTable: "tenants",
    childColumns: [
      "tenant_id"
    ],
    parentColumns: [
      "id"
    ]
  },
  {
    table: "billing_events",
    field: "tenant",
    foreignTable: "tenants",
    childColumns: [
      "tenant_id"
    ],
    parentColumns: [
      "id"
    ]
  },
  {
    table: "company_documents",
    field: "tenant",
    foreignTable: "tenants",
    childColumns: [
      "tenant_id"
    ],
    parentColumns: [
      "id"
    ]
  },
  {
    table: "company_document_reviews",
    field: "document",
    foreignTable: "company_documents",
    childColumns: [
      "document_id"
    ],
    parentColumns: [
      "id"
    ]
  },
  {
    table: "company_document_reviews",
    field: "tenant",
    foreignTable: "tenants",
    childColumns: [
      "tenant_id"
    ],
    parentColumns: [
      "id"
    ]
  },
  {
    table: "tenant_migration_jobs",
    field: "tenant",
    foreignTable: "tenants",
    childColumns: [
      "tenant_id"
    ],
    parentColumns: [
      "id"
    ]
  },
  {
    table: "tenant_migration_job_state",
    field: "job",
    foreignTable: "tenant_migration_jobs",
    childColumns: ["job_id"],
    parentColumns: ["id"]
  },
  {
    table: "backup_retention_holds",
    field: "tenant",
    foreignTable: "tenants",
    childColumns: ["tenant_id"],
    parentColumns: ["id"]
  },
  {
    table: "backup_retention_archive_evidence",
    field: "tenant",
    foreignTable: "tenants",
    childColumns: ["tenant_id"],
    parentColumns: ["id"]
  },
]);

const PRISMA_RELATION_SNAPSHOT = Object.freeze({
  operationalSchemaBlob: 'd32c55e4e025e9ee0ca1f5855bbf73d3d0f1bf2e',
  centralSchemaBlob: 'cca53fdc36cf9fe845fe902d17bd495e44d3b23d',
  operationalRelationCount: 97,
  centralRelationCount: 13,
});

module.exports = { OPERATIONAL_PRISMA_RELATIONS, CENTRAL_PRISMA_RELATIONS, PRISMA_RELATION_SNAPSHOT };
