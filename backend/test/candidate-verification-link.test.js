'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');

const service = read('modules/recruitment/candidateVerification.service.js');
const routes = read('modules/recruitment/recruitment.routes.js');
const migration = read('db-migrations/20261210_candidate_verification_sessions.sql');
const page = fs.readFileSync(path.join(root, '../frontend/src/pages/recruitment/CandidateVerificationPage.jsx'), 'utf8');

test('candidate verification links use random bearer tokens and persist only token hashes', () => {
  assert.match(service, /crypto\.randomBytes\(32\)\.toString\('base64url'\)/);
  assert.match(service, /createHash\('sha256'\)/);
  assert.match(service, /token_hash/);
  assert.match(service, /linkUrl:.*candidate-verification#/);
  assert.doesNotMatch(service, /console\.(log|info|warn).*token/i);
});

test('candidate sessions are tenant-scoped, expire and can be revoked', () => {
  assert.match(service, /withTenantRLS\(centralPrisma, centralTenantId/);
  assert.ok(service.includes('company_id = ' + '$' + '{companyId}::uuid'));
  assert.ok(service.includes('candidate_id = ' + '$' + '{candidateId}::uuid'));
  assert.match(service, /expires_at > NOW\(\)/);
  assert.match(service, /status = 'revoked'/);
  assert.match(migration, /ENABLE ROW LEVEL SECURITY/);
  assert.match(migration, /tenant_id::text = current_setting\('app\.current_tenant', true\)/);
});

test('public candidate routes are token-authenticated before HR authentication middleware', () => {
  const publicRoute = routes.indexOf("router.get('/candidate-verification/session'");
  const authMiddleware = routes.indexOf('router.use(auth)');
  assert.ok(publicRoute >= 0 && authMiddleware > publicRoute);
  assert.match(routes, /candidate-verification\/choice/);
  assert.match(routes, /candidate-verification\/withdraw/);
});

test('candidate page keeps token in fragment/header and does not collect UIDAI secrets or files', () => {
  assert.match(page, /window\.location\.hash/);
  assert.match(page, /history\.replaceState/);
  assert.match(page, /X-Candidate-Session/);
  assert.match(page, /myaadhaar\.uidai\.gov\.in/);
  assert.match(page, /zip_upload_pending_release/);
  assert.match(page, /Withdraw Aadhaar consent/);
  assert.doesNotMatch(page, /type="file"/);
  assert.doesNotMatch(page, /name="(?:otp|captcha|sharePhrase|aadhaarNumber)"/i);
});

test('alternative identity route does not require Aadhaar consent', () => {
  assert.match(service, /selectedMethod === 'alternative_id'/);
  assert.match(service, /aadhaarConsentAccepted !== false/);
  assert.match(service, /alternative_requested/);
  assert.match(service, /consent_withdrawn/);
});

test('consent withdrawal column exists and public choice endpoint is tenant-module gated', () => {
  assert.match(migration, /consent_withdrawn_at TIMESTAMPTZ/);
  const controller = read('modules/recruitment/recruitment.controller.js');
  assert.ok(controller.includes("if (!req.tenant?.id || !hasIdentityVerificationModule(req))"));
  assert.doesNotMatch(controller, /hasRecruitmentModule/);
  assert.ok(controller.includes("res.set('Cache-Control', 'no-store')"));
});


test('candidate link URLs come from configured frontend origin, not the request Host header', () => {
  const controller = read('modules/recruitment/recruitment.controller.js');
  assert.match(controller, /FRONTEND_URL/);
  assert.doesNotMatch(controller, /req\.get\('host'\)/);
});


test('public candidate session header is permitted by backend CORS', () => {
  const server = read('server.js');
  assert.ok(server.includes('X-Candidate-Session'));
});

test('employee identity links reuse the candidate-led tenant-scoped session and trusted frontend origin', () => {
  const employeeRoutes = read('modules/employees/employees.routes.js');
  const employeeController = read('modules/employees/employees.controller.js');
  const employeeProfile = fs.readFileSync(path.join(root, '../frontend/src/pages/employees/EmployeeProfilePage.jsx'), 'utf8');
  assert.match(service, /async function issueEmployeeVerificationLink/);
  assert.match(service, /async function revokeEmployeeVerificationLink/);
  assert.match(employeeRoutes, /router\.post\('\/:id\/verification-link'/);
  assert.match(employeeRoutes, /router\.post\('\/:id\/verification-link\/revoke'/);
  assert.match(employeeController, /candidateVerification\.issueEmployeeVerificationLink/);
  assert.match(employeeController, /candidateVerification\.revokeEmployeeVerificationLink/);
  assert.match(employeeController, /FRONTEND_URL/);
  assert.ok(employeeController.includes("['http:', 'https:'].includes(parsedUrl.protocol)"));
  assert.ok(employeeController.includes('parsedUrl.username || parsedUrl.password'));
  assert.doesNotMatch(employeeController, /req\.get\('host'\)/);
  assert.match(employeeProfile, /Request identity choice/);
  assert.match(employeeProfile, /employeeApi\.createVerificationLink/);
  assert.match(employeeProfile, /employeeApi\.revokeVerificationLink/);
});
