import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const BASE_URL = 'http://ci.localhost:4174';

async function waitForServer(child, timeoutMs = 30000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (child.exitCode !== null) throw new Error(`Vite exited early with code ${child.exitCode}`);
    try { if ((await fetch(BASE_URL)).ok) return; } catch { /* Server is starting. */ }
    await delay(250);
  }
  throw new Error('Vite did not become ready within 30 seconds');
}

test('Employee self-profile and Payslips render without the employees.view permission', { timeout: 90000 }, async (t) => {
  const server = spawn('npm', ['run', 'dev', '--', '--host', '127.0.0.1', '--port', '4174', '--strictPort'], {
    stdio: 'ignore',
    shell: process.platform === 'win32',
  });
  let browser;
  t.after(async () => {
    if (browser) await browser.close();
    if (server.exitCode === null) {
      server.kill('SIGTERM');
      await Promise.race([new Promise((resolve) => server.once('exit', resolve)), delay(3000)]);
      if (server.exitCode === null) server.kill('SIGKILL');
    }
  });

  await waitForServer(server);
  browser = await chromium.launch({ headless: true, args: ['--no-sandbox'] });
  const context = await browser.newContext();
  await context.addInitScript(() => {
    localStorage.setItem('hrms-auth', JSON.stringify({
      state: {
        isLoggedIn: true,
        user: {
          id: '00000000-0000-4000-8000-000000000101',
          name: 'CI Employee',
          email: 'employee@example.test',
          role: 'employee',
          employeeId: '00000000-0000-4000-8000-000000000102',
          permissions: { employees: { view: false } },
          is_platform_admin: false,
          isSetupComplete: true,
          isFirstLogin: false,
          tenantId: '00000000-0000-4000-8000-000000000103',
          subdomain: 'ci',
        },
        companyName: 'CI Workspace',
      },
      version: 2,
    }));
  });

  const requested = [];
  const page = await context.newPage();
  await page.route('**/api/v1/**', async (route) => {
    const url = new URL(route.request().url());
    requested.push(url.pathname);
    let data = [];
    if (url.pathname.endsWith('/employees/me')) {
      data = {
        id: '00000000-0000-4000-8000-000000000102',
        firstName: 'CI', lastName: 'Employee', employeeCode: 'CI-001',
        workEmail: 'employee@example.test', phone: '9999999999',
        dateOfJoining: '2024-01-15', status: 'active',
        department: { name: 'Engineering' }, designation: { name: 'Analyst' }, branch: { name: 'Delhi' },
      };
    } else if (url.pathname.endsWith('/payroll/my-salary')) {
      data = { ctcAnnual: 12000000 };
    } else if (url.pathname.endsWith('/payroll/my-payslips')) {
      data = [{ id: 'payslip-a', month: 3, year: 2026, basic: 5000000, hra: 1500000, gross: 7000000, pf_employee: 600000, esi_employee: 0, tds: 500000, net_salary: 8500000 }];
    }
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ success: true, data }) });
  });

  await page.goto(`${BASE_URL}/ess/profile`);
  await page.getByText('My profile', { exact: true }).waitFor({ state: 'visible' });
  await page.getByText('CI-001', { exact: true }).waitFor({ state: 'visible' });
  await page.getByText('Engineering', { exact: true }).waitFor({ state: 'visible' });

  await page.goto(`${BASE_URL}/ess/payslips`);
  await page.getByText('Annual CTC', { exact: true }).waitFor({ state: 'visible' });
  await page.getByText('₹1,20,000', { exact: true }).waitFor({ state: 'visible' });
  await page.getByText('₹85,000', { exact: true }).waitFor({ state: 'visible' });

  assert.ok(requested.includes('/api/v1/employees/me'));
  assert.ok(requested.includes('/api/v1/payroll/my-salary'));
  assert.ok(requested.includes('/api/v1/payroll/my-payslips'));
  assert.equal(requested.some((path) => path === '/api/v1/employees/00000000-0000-4000-8000-000000000102'), false);
  await context.close();
});
