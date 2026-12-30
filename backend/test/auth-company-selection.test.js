'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const service = fs.readFileSync(path.join(root, 'modules/auth/auth.service.js'), 'utf8');
const routes = fs.readFileSync(path.join(root, 'modules/auth/auth.routes.js'), 'utf8');
const loginPage = fs.readFileSync(path.join(__dirname, '../../frontend/src/pages/auth/SmartLoginPage.jsx'), 'utf8');
const forgotPage = fs.readFileSync(path.join(__dirname, '../../frontend/src/pages/auth/ForgotPasswordPage.jsx'), 'utf8');

test('company identity resolves only the user indexed to the selected Central tenant', () => {
  const start = service.indexOf('async resolveUserIdentity(');
  const end = service.indexOf('async lookupCompanies(', start);
  const method = service.slice(start, end);
  assert.match(method, /central_user_index/);
  assert.match(method, /const normalizedEmail = email\\.toLowerCase\\(\\)\\.trim\\(\\)/);
  assert.match(method, /company_id = \$\{tenantId\}/);
  assert.match(method, /SELECT user_id/);
  assert.match(method, /id: memberships\[0\]\.user_id/);
  assert.match(method, /requestedCompanyId && requestedCompanyId !== user\.company_id/);
});

test('password login binds the user lookup to tenant-indexed user ID and company ID', () => {
  const start = service.indexOf('async validateUserLogin(');
  const end = service.indexOf('async isPlatformAdmin(', start);
  const method = service.slice(start, end);
  assert.match(method, /this\.resolveUserIdentity\(db, tenantId, email, companyId\)/);
  assert.match(method, /id: identity\.userId/);
  assert.match(method, /company_id: identity\.companyId/);
  assert.doesNotMatch(method, /findFirst\(\{\s*where:\s*\{\s*email:/);
});

test('login route passes selected tenant and operational company IDs', () => {
  assert.match(routes, /validateUserLogin\(activeDb, tenantId, normalizedEmail, password, companyId\)/);
});

test('OTP send and verify bind to tenant and operational company identity', () => {
  assert.match(service, /buildOtpIdentifier\(tenantId, companyId, email\)/);
  assert.match(routes, /sendOtp\(activeDb, tenantId, companyResolution\.companyId, normalizedEmail, purpose\)/);
  assert.match(routes, /verifyOtp\(activeDb, tenantId, companyId, normalizedEmail, otp, purpose\)/);
  assert.match(routes, /id: companyResolution\.userId, email: normalizedEmail, company_id: companyResolution\.companyId/);
});

test('forgot-password passes Central tenant ID and normalized email in resolver argument order', () => {
  const start = routes.indexOf("router.post('/forgot-password'");
  const end = routes.indexOf("router.post('/reset-password'", start);
  const route = routes.slice(start, end);
  assert.match(route, /resolveCompanyForEmail\(activeDb, tenantId, normalizedEmail, requestedCompanyId\)/);
});

test('forgot-password resolves a tenant-indexed operational user before creating reset token', () => {
  const start = routes.indexOf("router.post('/forgot-password'");
  const end = routes.indexOf("router.post('/reset-password'", start);
  const route = routes.slice(start, end);
  assert.match(route, /resolveCompanyForEmail\(activeDb, tenantId, normalizedEmail, requestedCompanyId\)/);
  assert.match(route, /id: companyResolution\.userId, email: normalizedEmail, company_id: companyResolution\.companyId/);
  assert.match(route, /tx\.password_resets\.create/);
  assert.match(route, /activeDb\.\$transaction\(async \(tx\)/);
});

test('login UI submits the selected company ID', () => {
  assert.match(loginPage, /companyId: selectedCompanyId \|\| company\?\.companyId \|\| null/);
  assert.match(loginPage, /Choose your legal company/);
});

test('forgot-password UI submits the selected company ID', () => {
  assert.match(forgotPage, /companyId,/);
  assert.match(forgotPage, /Legal Company/);
});


test('password login blocks deleted and terminated employee accounts', () => {
  const start = service.indexOf('async validateUserLogin(');
  const end = service.indexOf('async isPlatformAdmin(', start);
  const method = service.slice(start, end);
  assert.match(method, /!this\.hasActiveEmployee\(user\)/);
  assert.match(service, /\['active', 'probation', 'notice'\]\.includes/);
});


test('refresh token cannot renew a session for a deleted or terminated employee', () => {
  const start = routes.indexOf("router.post('/refresh'");
  const end = routes.indexOf("router.", start + 20);
  const route = routes.slice(start, end > start ? end : undefined);
  assert.match(route, /!authService\.hasActiveEmployee\(user\)/);
});


test('authentication fails closed when a user references a foreign-company Employee or Role', () => {
  const helperStart = service.indexOf('hasValidCompanyRelations(user)');
  const helperEnd = service.indexOf('buildUserPayload(', helperStart);
  const helper = service.slice(helperStart, helperEnd);
  assert.match(helper, /user\.role\.company_id === user\.company_id/);
  assert.match(helper, /user\.role\.company_id == null && user\.role\.is_system === true/);
  assert.match(helper, /user\.employee\.company_id !== user\.company_id/);

  const loginStart = service.indexOf('async validateUserLogin(');
  const loginEnd = service.indexOf('async isPlatformAdmin(', loginStart);
  assert.match(service.slice(loginStart, loginEnd), /!this\.hasValidCompanyRelations\(user\)/);
  assert.match(service.slice(loginStart, loginEnd), /!this\.hasActiveEmployee\(user\)/);
  assert.match(routes, /!authService\.hasActiveEmployee\(user\)/);

  const otpStart = routes.indexOf("if (purpose === 'login')");
  const otpEnd = routes.indexOf("router.", otpStart + 20);
  assert.match(routes.slice(otpStart, otpEnd), /authService\.hasValidCompanyRelations\(user\)/);

  const refreshStart = routes.indexOf("router.post('/refresh'");
  const refreshEnd = routes.indexOf("router.", refreshStart + 20);
  assert.match(routes.slice(refreshStart, refreshEnd), /authService\.hasValidCompanyRelations\(user\)/);

  const ottStart = routes.indexOf("router.post('/ott/exchange'");
  assert.notEqual(ottStart, -1);
  const ottRoute = routes.slice(ottStart, routes.indexOf('\n});', ottStart));
  assert.match(ottRoute, /Cross-tenant one-time token exchange is temporarily disabled/);
  assert.match(ottRoute, /410/);
  assert.doesNotMatch(ottRoute, /authService\.hasValidCompanyRelations/);
});
