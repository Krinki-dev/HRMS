import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const wizard = readFileSync(new URL('../src/pages/onboarding/OnboardingWizard.jsx', import.meta.url), 'utf8');
const routes = readFileSync(new URL('../../backend/modules/payroll/payroll.routes.js', import.meta.url), 'utf8');

test('onboarding saves salary components through the mounted salary-structure API', () => {
  assert.match(wizard, /api\.post\(['"]\/payroll\/salary-structures['"]/);
  assert.match(routes, /router\.post\([\s\S]*?['"]\/salary-structures['"][\s\S]*?c\.createSalaryStructure/);
  assert.doesNotMatch(wizard, /\/payroll\/salary-components/);
});
