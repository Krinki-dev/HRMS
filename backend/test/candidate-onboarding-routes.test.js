'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');

test('candidate public onboarding requires tenant Recruitment entitlement and rate limits every endpoint', () => {
  const routes = fs.readFileSync(path.join(root, 'modules/recruitment/candidate-onboarding.public.routes.js'), 'utf8');
  assert.match(routes, /function requireRecruitmentEntitlement\(req, res, next\)/);
  assert.match(routes, /if \(!Array\.isArray\(modules\) \|\| !modules\.includes\('recruitment'\)\)/);
  assert.match(routes, /router\.use\(requireRecruitmentEntitlement\)/);
  assert.match(routes, /router\.get\('\/session', uploadLimiter/);
  assert.match(routes, /router\.post\('\/method', uploadLimiter/);
  assert.match(routes, /router\.post\('\/consent', uploadLimiter/);
  assert.match(routes, /router\.post\('\/consent\/withdraw', uploadLimiter/);
  assert.match(routes, /router\.post\('\/upload-zip', uploadLimiter/);
});

test('candidate onboarding bearer token is accepted only from Authorization header', () => {
  const controller = fs.readFileSync(path.join(root, 'modules/recruitment/candidate-onboarding.public.controller.js'), 'utf8');
  assert.match(controller, /req\.headers\.authorization/);
  assert.match(controller, /\^Candidate\\s\+/);
  assert.doesNotMatch(controller, /req\.query\.(token|invite)/);
  assert.doesNotMatch(controller, /req\.params\.(token|invite)/);
});

test('HR candidate document downloads require sensitive recruitment permission', () => {
  const routes = fs.readFileSync(path.join(root, 'modules/recruitment/recruitment.routes.js'), 'utf8');
  assert.match(routes, /candidates\/:id\/onboarding-documents.*checkSensitivePermission\('recruitment', 'view_sensitive'\)/);
});

test('public candidate onboarding router is mounted before authenticated recruitment router', () => {
  const server = fs.readFileSync(path.join(root, 'server.js'), 'utf8');
  const publicMount = server.indexOf("app.use('/api/v1/recruitment/candidate-onboarding'");
  const authenticatedMount = server.indexOf("app.use('/api/v1/recruitment',");
  assert.ok(publicMount >= 0 && authenticatedMount >= 0 && publicMount < authenticatedMount);
  assert.match(server, /publicPrefixes\s*=\s*\[[\s\S]*'\/api\/v1\/recruitment\/candidate-onboarding\/'/);
});
