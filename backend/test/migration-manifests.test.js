'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { readMigrationFiles } = require('../scripts/migration-runner');

const root = path.join(__dirname, '../db-migrations');

test('Central and Operational manifests load separate, ordered, checksum-backed SQL streams', () => {
  const central = readMigrationFiles(path.join(root, 'central'));
  const operational = readMigrationFiles(path.join(root, 'operational'));
  assert.equal(central.length, 23);
  assert.equal(operational.length, 27);
  assert.ok(central.every((item, index) => index === 0 || central[index - 1].name < item.name));
  assert.ok(operational.every((item, index) => index === 0 || operational[index - 1].name < item.name));
  assert.ok(central.every((item) => /^[a-f0-9]{64}$/.test(item.checksum)));
  assert.ok(operational.every((item) => /^[a-f0-9]{64}$/.test(item.checksum)));
  assert.ok(!central.some((item) => item.name.includes('inventory')));
  assert.ok(!central.some((item) => item.name.includes('classification_preview')));
  const runtimeRoleContract = central.find((item) => item.name === '20270101100000_tenant_runtime_role_credentials.sql');
  assert.ok(runtimeRoleContract, 'managed tenant runtime-role credential contract must be registered');
  for (const field of ['runtime_db_url_enc', 'runtime_role_name', 'runtime_role_status', 'runtime_role_generation']) {
    assert.ok(runtimeRoleContract.sql.includes(field), `missing runtime-role contract field: ${field}`);
  }
  assert.ok(operational.some((item) => item.name.includes('asset_fnf_recovery_finance_approval')));
  const otpIntegrity = operational.find((item) => item.name === '20270101070000_otp_store_tenant_company_integrity.sql');
  assert.ok(otpIntegrity, 'OTP tenant/company ownership migration must be registered');
  assert.ok(otpIntegrity.sql.includes('regexp_match('));
  assert.ok(otpIntegrity.sql.includes('otp_store_company_fk'));
  assert.ok(otpIntegrity.sql.includes('otp_store_tenant_company_identifier_ck'));
  assert.ok(otpIntegrity.sql.includes('ALTER COLUMN tenant_id SET NOT NULL'));
  assert.ok(otpIntegrity.sql.includes('ALTER COLUMN company_id SET NOT NULL'));
  const shiftSwapIntegrity = operational.find((item) => item.name === '20270101000000_shift_swap_company_integrity.sql');
  assert.ok(shiftSwapIntegrity, 'same-company Shift Swap integrity migration must be registered');
  for (const constraint of [
    'shift_swap_requester_employee_company_fk',
    'shift_swap_target_employee_company_fk',
    'shift_swap_requester_shift_company_fk',
    'shift_swap_target_shift_company_fk',
  ]) assert.ok(shiftSwapIntegrity.sql.includes(constraint), `missing same-company constraint: ${constraint}`);
  assert.ok(shiftSwapIntegrity.sql.includes('REFERENCES employees (company_id, id)'));
  assert.ok(shiftSwapIntegrity.sql.includes('REFERENCES shifts (company_id, id)'));
  const regularizationIntegrity = operational.find((item) => item.name === '20270101003000_regularization_company_integrity.sql');
  assert.ok(regularizationIntegrity, 'regularization company ownership migration must be registered');
  assert.ok(regularizationIntegrity.sql.includes('regularization_requests_company_employee_fk'));
  assert.ok(regularizationIntegrity.sql.includes('REFERENCES employees (company_id, id)'));
  const leaveEncashmentIntegrity = operational.find((item) => item.name === '20270101010000_leave_encashment_company_integrity.sql');
  assert.ok(leaveEncashmentIntegrity, 'leave encashment company ownership migration must be registered');
  for (const constraint of ['leave_encashments_company_employee_fk', 'leave_encashments_company_leave_type_fk', 'leave_encashments_payslip_employee_fk']) assert.ok(leaveEncashmentIntegrity.sql.includes(constraint), `missing leave encashment constraint: ${constraint}`);
  const payrollBonusIntegrity = operational.find((item) => item.name === '20270101013000_payroll_bonus_company_integrity.sql');
  assert.ok(payrollBonusIntegrity, 'payroll bonus company ownership migration must be registered');
  for (const constraint of ['payroll_bonuses_company_run_fk', 'payroll_bonuses_company_employee_fk']) assert.ok(payrollBonusIntegrity.sql.includes(constraint), `missing payroll bonus constraint: ${constraint}`);
  assert.ok(payrollBonusIntegrity.sql.includes('REFERENCES payroll_runs (company_id, id)'));
  assert.ok(payrollBonusIntegrity.sql.includes('REFERENCES employees (company_id, id)'));
  const tdsIntegrity = operational.find((item) => item.name === '20270101020000_tds_declaration_company_integrity.sql');
  assert.ok(tdsIntegrity, 'TDS declaration company ownership migration must be registered');
  assert.ok(tdsIntegrity.sql.includes('tds_declarations_company_employee_fk'));
  assert.ok(tdsIntegrity.sql.includes('REFERENCES employees (company_id, id)'));
  const fnfIntegrity = operational.find((item) => item.name === '20270101023000_fnf_settlement_company_integrity.sql');
  assert.ok(fnfIntegrity, 'FnF settlement company ownership migration must be registered');
  for (const constraint of ['fnf_settlements_company_employee_fk', 'fnf_settlements_exit_employee_fk', 'fnf_settlements_payslip_employee_fk']) assert.ok(fnfIntegrity.sql.includes(constraint), `missing FnF constraint: ${constraint}`);
  assert.ok(fnfIntegrity.sql.includes('REFERENCES employees (company_id, id)'));
  assert.ok(fnfIntegrity.sql.includes('REFERENCES employee_exits (id, employee_id)'));
  assert.ok(fnfIntegrity.sql.includes('REFERENCES payslips (id, employee_id)'));
  const expenseIntegrity = operational.find((item) => item.name === '20270101030000_expense_claim_company_integrity.sql');
  assert.ok(expenseIntegrity, 'expense claim company ownership migration must be registered');
  for (const constraint of ['expense_claims_company_employee_fk', 'expense_claims_payslip_employee_fk']) assert.ok(expenseIntegrity.sql.includes(constraint), `missing expense claim constraint: ${constraint}`);
  assert.ok(expenseIntegrity.sql.includes('REFERENCES employees (company_id, id)'));
  assert.ok(expenseIntegrity.sql.includes('REFERENCES payslips (id, employee_id)'));
  const employeeSalaryIntegrity = operational.find((item) => item.name === '20270101040000_employee_salary_company_integrity.sql');
  assert.ok(employeeSalaryIntegrity, 'employee salary company ownership migration must be registered');
  for (const constraint of ['employee_salaries_company_employee_fk', 'employee_salaries_company_salary_structure_fk']) assert.ok(employeeSalaryIntegrity.sql.includes(constraint), `missing employee salary constraint: ${constraint}`);
  assert.ok(employeeSalaryIntegrity.sql.includes('REFERENCES employees (company_id, id)'));
  assert.ok(employeeSalaryIntegrity.sql.includes('REFERENCES salary_structures (company_id, id)'));
  const leaveIntegrity = operational.find((item) => item.name === '20270101050000_leave_balance_application_company_integrity.sql');
  assert.ok(leaveIntegrity, 'leave balance/application company integrity migration must be registered');
  for (const constraint of ['leave_balances_company_employee_fk', 'leave_balances_company_leave_type_fk', 'leave_applications_company_employee_fk', 'leave_applications_company_leave_type_fk', 'leave_applications_policy_version_leave_type_fk']) assert.ok(leaveIntegrity.sql.includes(constraint), `missing leave ownership constraint: ${constraint}`);
  assert.ok(leaveIntegrity.sql.includes('REFERENCES employees (company_id, id)'));
  assert.ok(leaveIntegrity.sql.includes('REFERENCES leave_types (company_id, id)'));
  assert.ok(leaveIntegrity.sql.includes('REFERENCES leave_policy_versions (leave_type_id, id)'));
  const payslipIntegrity = operational.find((item) => item.name === '20270101033000_payslip_company_integrity.sql');
  assert.ok(payslipIntegrity, 'payslip company ownership migration must be registered');
  for (const constraint of ['payslips_company_run_fk', 'payslips_company_employee_fk']) assert.ok(payslipIntegrity.sql.includes(constraint), `missing payslip constraint: ${constraint}`);
  assert.ok(payslipIntegrity.sql.includes('REFERENCES payroll_runs (company_id, id)'));
  assert.ok(payslipIntegrity.sql.includes('REFERENCES employees (company_id, id)'));
  assert.ok(operational.every((item) => !/\bpublic\./i.test(item.sql)), 'Operational migrations must honor the target schema search_path');
});
