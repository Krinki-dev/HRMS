'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const schemaPath = path.resolve(__dirname, '../prisma/schema.prisma');
const schema = fs.readFileSync(schemaPath, 'utf8');

const expected = {
  direct: [
    'branches', 'departments', 'designations', 'employees', 'employee_leave_locks',
    'users', 'roles', 'regularization_requests', 'shift_swap_requests', 'shifts', 'holidays', 'leave_types', 'salary_structures',
    'payroll_runs', 'payroll_publication_deliveries', 'leave_encashments', 'payroll_bonuses', 'tds_declarations', 'compliance_filings', 'compliance_files',
    'job_requisitions', 'job_postings', 'candidates', 'candidate_onboarding_invites',
    'candidate_onboarding_consents', 'candidate_documents', 'appraisal_cycles', 'trainings',
    'assets', 'expense_policies', 'automation_tasks', 'automation_credentials',
    'automation_schedules', 'notification_config', 'accounting_integrations', 'backup_config',
    'tenant_db_config', 'tenant_branding', 'audit_logs', 'temp_exports', 'announcements',
    'surveys', 'employee_onboarding_draft', 'employee_photo_consents',
  ],
  inherited: [
    'employee_documents', 'employee_bank_accounts', 'password_resets', 'token_blacklist',
    'employee_shifts', 'employee_shift_overrides', 'leave_policy_versions', 'attendance', 'leave_balances', 'leave_applications', 'employee_salaries',
    'payslips', 'employee_transfers', 'employee_exits', 'exit_checklist_items',
    'candidate_stage_history', 'interviews', 'interview_feedback', 'offers', 'performance_goals',
    'appraisals', 'training_nominations', 'training_attendance', 'training_feedback',
    'training_certificates', 'asset_allocations', 'expense_items', 'automation_logs',
    'automation_screenshots', 'announcement_reads', 'survey_questions', 'survey_responses',
    'employee_addresses', 'employee_education', 'employee_family', 'employee_prev_employment',
  ],
  unlinked: [
    'companies', 'otp_store', 'temp_auth_tokens', 'compoff_records',
    'fnf_settlements', 'pt_slabs',
    'lwf_rules', 'expense_claims', 'portal_urls', 'sync_conflict_logs', 'system_logs',
  ],
};

function parseModels(source) {
  const declarations = [...source.matchAll(/^model\s+(\w+)\s*\{/gm)];
  return declarations.map((match, index) => {
    const start = match.index;
    const next = declarations[index + 1]?.index ?? source.length;
    const block = source.slice(start, next).split('\n}')[0];
    const fields = block.split('\n').filter((line) => /^\s+\w+\s+/.test(line) && !line.trim().startsWith('@@'));
    const hasCompanyId = fields.some((line) => /^\s+company_id\s/.test(line));
    const hasRelation = fields.some((line) => /@relation/.test(line));
    return { name: match[1], block, hasCompanyId, hasRelation };
  });
}

test('every Operational Prisma model is classified exactly once for company ownership', () => {
  const models = parseModels(schema);
  const actual = {
    direct: models.filter((model) => model.hasCompanyId).map((model) => model.name).sort(),
    inherited: models.filter((model) => !model.hasCompanyId && model.hasRelation).map((model) => model.name).sort(),
    unlinked: models.filter((model) => !model.hasCompanyId && !model.hasRelation).map((model) => model.name).sort(),
  };
  for (const category of Object.keys(expected)) {
    assert.deepEqual(actual[category], [...expected[category]].sort(), `Update the Operational ownership manifest for category: ${category}`);
  }
  assert.equal(models.length, 91, 'A schema model was added or removed; reconcile the P0 ownership inventory.');
});


test('the 91-model verification matrix covers every Operational Prisma model exactly once', () => {
  const matrixPath = path.resolve(__dirname, '../../HRMS_Blueprint/cycles/CYCLE-01-87-MODEL-VERIFICATION-MATRIX.md');
  const matrix = fs.readFileSync(matrixPath, 'utf8');
  const rows = matrix.split('\n').map((line) => {
    const match = line.match(/^\| \x60([^\x60]+)\x60 \| (Direct company_id|Inherited via Prisma relation|No direct company_id or Prisma relation) \| (VERIFIED|NEEDS_RECHECK|NOT_ASSESSED) \|/);
    return match ? { name: match[1], ownership: match[2], status: match[3] } : null;
  }).filter(Boolean);

  const schemaModels = parseModels(schema);
  const schemaOwnership = new Map(schemaModels.map((model) => [
    model.name,
    model.hasCompanyId ? 'Direct company_id'
      : model.hasRelation ? 'Inherited via Prisma relation'
        : 'No direct company_id or Prisma relation',
  ]));

  assert.equal(rows.length, 91, 'The matrix must contain one disposition row for every Operational model.');
  assert.equal(new Set(rows.map((row) => row.name)).size, 91, 'The matrix must not duplicate an Operational model.');
  assert.deepEqual(
    rows.map((row) => row.name).sort(),
    [...schemaOwnership.keys()].sort(),
    'The matrix model set must exactly match the Operational Prisma schema.',
  );
  for (const row of rows) {
    assert.equal(row.ownership, schemaOwnership.get(row.name), `Ownership classification drift for ${row.name}`);
    assert.ok(['VERIFIED', 'NEEDS_RECHECK', 'NOT_ASSESSED'].includes(row.status), `Invalid status for ${row.name}`);
  }
});
