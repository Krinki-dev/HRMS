import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const workflow = readFileSync(new URL('../../.github/workflows/frontend-build.yml', import.meta.url), 'utf8');
const browserTest = readFileSync(new URL('./platformAdmin.browser.test.js', import.meta.url), 'utf8');
const essBrowserTest = readFileSync(new URL('./ess.browser.test.js', import.meta.url), 'utf8');

test('frontend CI installs Chromium, executes browser tests and still builds the production bundle', () => {
  assert.match(workflow, /playwright install --with-deps chromium/);
  assert.match(workflow, /run: npm test/);
  assert.match(workflow, /run: npm run build/);
  assert.match(browserTest, /chromium\.launch/);
  assert.match(browserTest, /waitForURL\('\*\*\/admin\/dashboard'\)/);
  assert.match(essBrowserTest, /chromium\.launch/);
  assert.match(essBrowserTest, /employees\/me/);
  assert.match(essBrowserTest, /payroll\/my-salary/);
  assert.match(essBrowserTest, /employees\.view/);
});
