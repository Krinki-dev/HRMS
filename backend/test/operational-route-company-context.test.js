'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const protectedRoutes = [
  'modules/assets/assets.routes.js',
  'modules/attendance/attendance.routes.js',
  'modules/audit/audit.routes.js',
  'modules/compliance/compliance.routes.js',
  'modules/dashboard/dashboard.routes.js',
  'modules/employees/employees.routes.js',
  'modules/expenses/expenses.routes.js',
  'modules/leave/leave.routes.js',
  'modules/notifications/notification.routes.js',
  'modules/notifications/notifications.routes.js',
  'modules/payroll/payroll.routes.js',
  'modules/performance/performance.routes.js',
  'modules/recruitment/recruitment.routes.js',
  'modules/reports/reports.routes.js',
  'modules/roles/roles.routes.js',
  'modules/settings/settings.routes.js',
  'modules/training/training.routes.js',
  'modules/automation/automation.routes.js',
  'modules/automation/management/management.routes.js',
  'modules/automation/kyc/kyc.routes.js',
];

test('every authenticated Operational router requires an explicit company context', () => {
  const backendRoot = path.resolve(__dirname, '..');
  for (const relativePath of protectedRoutes) {
    const filePath = path.join(backendRoot, relativePath);
    const source = fs.readFileSync(filePath, 'utf8');
    assert.match(source, /requireCompanyContext/, `${relativePath} must import the company-context guard`);
    assert.match(
      source,
      /router\.use\(auth\);\s*router\.use\(requireCompanyContext\)|auth,\s*requireCompanyContext,/,
      `${relativePath} must execute the company-context guard after authentication`,
    );
  }
});

test('every mounted Operational router is either company-guarded or explicitly exempted', () => {
  const backendRoot = path.resolve(__dirname, '..');
  const serverSource = fs.readFileSync(path.join(backendRoot, 'server.js'), 'utf8');
  const automationIndex = fs.readFileSync(path.join(backendRoot, 'modules/automation/index.js'), 'utf8');

  const directModules = [...serverSource.matchAll(/require\\(['"]\\.\\/(modules\\/[^'"]+)['"]\\)/g)]
    .map((match) => match[1]);
  const safeUseModules = [...serverSource.matchAll(/safeUse\\([^,]+,\\s*['"]\\.\\/(modules\\/[^'"]+)['"]\\)/g)]
    .map((match) => match[1]);
  const nestedAutomationModules = [...automationIndex.matchAll(/router\\.use\\([^,]+,\\s*require\\(['"]\\.\\/([^'"]+)['"]\\)\\)/g)]
    .map((match) => `modules/automation/${match[1]}`);

  const mountedRouteModules = [...directModules, ...safeUseModules, ...nestedAutomationModules]
    .filter((modulePath) => modulePath.endsWith('.routes'))
    .map((modulePath) => modulePath.replace(/\\.js$/, ''));

  // These routes intentionally use a different trust boundary: platform identity,
  // login/session bootstrap, or signed candidate sessions. GST is public by current
  // product contract and is tracked separately for rate/cost/ownership controls.
  const explicitPublicOrPlatformExemptions = new Set([
    'modules/platform/platform.routes',
    'modules/platform/brand.routes',
    'modules/platform/plans.routes',
    'modules/platform/admin.routes',
    'modules/platform/subscription.routes',
    'modules/auth/auth.routes',
    'modules/recruitment/candidate-onboarding.public.routes',
    'modules/automation/gst/gst.routes',
  ]);
  const guarded = new Set(protectedRoutes.map((modulePath) => modulePath.replace(/\\.js$/, '')));

  for (const modulePath of mountedRouteModules) {
    if (explicitPublicOrPlatformExemptions.has(modulePath)) continue;
    assert.ok(
      guarded.has(modulePath),
      `${modulePath} is mounted by server.js/automation index but is missing from the company-context guard inventory`,
    );
  }
});
