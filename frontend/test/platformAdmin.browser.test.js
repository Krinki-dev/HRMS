import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const BASE_URL = 'http://127.0.0.1:4173';

async function waitForServer(child, timeoutMs = 30000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (child.exitCode !== null) throw new Error(`Vite exited early with code ${child.exitCode}`);
    try {
      const response = await fetch(BASE_URL);
      if (response.ok) return;
    } catch { /* Server is still starting. */ }
    await delay(250);
  }
  throw new Error('Vite did not become ready within 30 seconds');
}

test('Platform Admin browser routes render for Central admins and reject tenant admins', {
  timeout: 90000,
}, async (t) => {
  const server = spawn('npm', ['run', 'dev', '--', '--host', '127.0.0.1', '--port', '4173', '--strictPort'], {
    stdio: 'ignore',
    shell: process.platform === 'win32',
  });
  let browser;
  t.after(async () => {
    if (browser) await browser.close();
    if (server.exitCode === null) {
      server.kill('SIGTERM');
      await Promise.race([
        new Promise((resolve) => server.once('exit', resolve)),
        delay(3000),
      ]);
      if (server.exitCode === null) server.kill('SIGKILL');
    }
  });

  await waitForServer(server);
  browser = await chromium.launch({ headless: true, args: ['--no-sandbox'] });

  // Exercise the actual two-step login UI with deterministic API fixtures.
  const loginContext = await browser.newContext();
  const loginPage = await loginContext.newPage();
  const tenantId = '00000000-0000-4000-8000-000000000003';
  const companyId = '00000000-0000-4000-8000-000000000004';
  await loginPage.route('**/api/**', async (route) => {
    const url = new URL(route.request().url());
    const body = route.request().method() === 'POST' ? route.request().postDataJSON() : {};
    if (url.pathname.endsWith('/auth/lookup')) {
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ success: true, data: { found: true, choices: [{ tenantId, companyName: 'CI Workspace', subdomain: 'dev' }] } }),
      });
    }
    if (url.pathname.endsWith('/auth/lookup-companies')) {
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ success: true, data: { choices: [{ companyId, name: 'CI Operating Company' }] } }),
      });
    }
    if (url.pathname.endsWith('/auth/login')) {
      assert.equal(body.email, 'platform-admin@example.test');
      assert.equal(body.password, 'Browser-Test-Password-123!');
      assert.equal(body.tenantId, tenantId);
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          success: true,
          data: {
            accessToken: 'ci-browser-access-token',
            user: {
              id: '00000000-0000-4000-8000-000000000001',
              name: 'CI Platform Admin',
              email: 'platform-admin@example.test',
              role: 'Super Admin',
              is_platform_admin: true,
              isSetupComplete: true,
              isFirstLogin: false,
              tenantId,
              subdomain: 'dev',
            },
          },
        }),
      });
    }
    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ success: true, data: {} }),
    });
  });

  await loginPage.goto(`${BASE_URL}/login`);
  await loginPage.getByPlaceholder('you@yourcompany.com').fill('platform-admin@example.test');
  await loginPage.getByRole('button', { name: 'Continue →' }).click();
  await loginPage.locator('input[type="password"]').waitFor({ state: 'visible' });
  await loginPage.locator('input[type="password"]').fill('Browser-Test-Password-123!');
  await loginPage.getByRole('button', { name: 'Sign in →' }).click();
  await loginPage.waitForURL('**/admin/dashboard');
  await loginPage.locator('.admin-sidebar').waitFor({ state: 'visible' });
  await loginContext.close();

  const adminContext = await browser.newContext();
  await adminContext.addInitScript(() => {
    localStorage.setItem('hrms-auth', JSON.stringify({
      state: {
        isLoggedIn: true,
        user: {
          id: '00000000-0000-4000-8000-000000000001',
          name: 'CI Platform Admin',
          email: 'platform-admin@example.test',
          role: 'Super Admin',
          is_platform_admin: true,
          isSetupComplete: true,
          isFirstLogin: false,
          subdomain: null,
        },
        companyName: 'Syntern HRMS',
      },
      version: 2,
    }));
  });
  const adminPage = await adminContext.newPage();
  await adminPage.route('**/api/**', (route) => route.fulfill({
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify({ success: true, data: {} }),
  }));

  await adminPage.goto(`${BASE_URL}/admin/dashboard`);
  await adminPage.locator('.admin-sidebar').waitFor({ state: 'visible' });
  await adminPage.getByText('CI Platform Admin').waitFor({ state: 'visible' });
  await adminPage.getByRole('link', { name: /Provisioning Queue/ }).waitFor({ state: 'visible' });
  await adminPage.getByRole('link', { name: /Identity Mapping/ }).waitFor({ state: 'visible' });

  await adminPage.getByRole('link', { name: /Provisioning Queue/ }).click();
  await adminPage.waitForURL('**/admin/provisioning');
  await assert.doesNotReject(() => adminPage.getByText('Provisioning Queue', { exact: true }).first().waitFor({ state: 'visible' }));

  await adminPage.getByRole('link', { name: /Identity Mapping/ }).click();
  await adminPage.waitForURL('**/admin/identity-mapping');
  await adminPage.getByText('Operational Company Identity Queue', { exact: true }).waitFor({ state: 'visible' });

  const tenantContext = await browser.newContext();
  await tenantContext.addInitScript(() => {
    localStorage.setItem('hrms-auth', JSON.stringify({
      state: {
        isLoggedIn: true,
        user: {
          id: '00000000-0000-4000-8000-000000000002',
          name: 'CI Tenant Super Admin',
          email: 'tenant-admin@example.test',
          role: 'Super Admin',
          is_platform_admin: false,
          isSetupComplete: true,
          isFirstLogin: false,
          tenantId: '00000000-0000-4000-8000-000000000003',
        },
      },
      version: 2,
    }));
  });
  const tenantPage = await tenantContext.newPage();
  await tenantPage.route('**/api/**', (route) => route.fulfill({
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify({ success: true, data: {} }),
  }));
  await tenantPage.goto(`${BASE_URL}/admin/dashboard`);
  await tenantPage.waitForURL('**/login');
  assert.match(tenantPage.url(), /\/login$/);
  await tenantContext.close();
  await adminContext.close();
});
