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

test('Employee attendance, self-profile, Payslips, leave application and TDS declaration work without the employees.view permission', { timeout: 90000 }, async (t) => {
  const server = spawn('npm', ['run', 'dev', '--', '--host', '0.0.0.0', '--port', '4174', '--strictPort'], {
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
  let leaveSubmission = null;
  let tdsDeclarationSubmission = null;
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
    } else if (url.pathname.endsWith('/attendance')) {
      data = [{ id: 'attendance-a', date: '2026-12-21T00:00:00.000Z', status: 'present', check_in: '2026-12-21T03:30:00.000Z', check_out: '2026-12-21T12:30:00.000Z' }];
    } else if (url.pathname.endsWith('/payroll/my-salary')) {
      data = { ctcAnnual: 12000000 };
    } else if (url.pathname.endsWith('/payroll/my-payslips')) {
      data = [{ id: 'payslip-a', month: 3, year: 2026, basic: 5000000, hra: 1500000, gross: 7000000, pf_employee: 600000, esi_employee: 0, tds: 500000, net_salary: 8500000 }];
    } else if (url.pathname.endsWith('/leave/types')) {
      data = [{ id: 'leave-type-a', name: 'Casual Leave', code: 'CL' }];
    } else if (url.pathname.endsWith('/leave/my')) {
      data = [];
    } else if (url.pathname.endsWith('/leave/balances')) {
      data = [{ leaveType: { id: 'leave-type-a' }, remainingDays: 10 }];
    } else if (url.pathname.endsWith('/leave/apply') && route.request().method() === 'POST') {
      leaveSubmission = JSON.parse(route.request().postData() || '{}');
      data = { id: 'leave-a', status: 'pending' };
    } else if (url.pathname.endsWith('/compliance/tds/declaration')) {
      if (route.request().method() === 'POST') {
        tdsDeclarationSubmission = JSON.parse(route.request().postData() || '{}');
        data = { id: 'tds-declaration-a' };
      } else {
        data = { data: { regime: 'new', hra_rent: 0, landlord_pan: null, section_80c: 0, section_80d: 0, section_80g: 0, home_loan_interest: 0, lta: 0 } };
      }
    } else if (url.pathname.endsWith('/compliance/tds')) {
      data = { hasPayroll: false };
    }
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ success: true, data }) });
  });

  await page.goto(`${BASE_URL}/ess`);
  await page.getByText('This week', { exact: true }).waitFor({ state: 'visible' });
  await page.getByText('present', { exact: true }).waitFor({ state: 'visible' });
  assert.ok(requested.includes('/api/v1/attendance'));

  await page.goto(`${BASE_URL}/ess/profile`);
  await page.getByText('My profile', { exact: true }).waitFor({ state: 'visible' });
  await page.getByText('CI-001', { exact: true }).waitFor({ state: 'visible' });
  await page.getByText('Engineering', { exact: true }).waitFor({ state: 'visible' });

  await page.goto(`${BASE_URL}/ess/payslips`);
  await page.getByText('Annual CTC', { exact: true }).waitFor({ state: 'visible' });
  await page.getByText('₹1,20,000', { exact: true }).waitFor({ state: 'visible' });
  await page.getByRole('cell', { name: '₹85,000' }).waitFor({ state: 'visible' });

  assert.ok(requested.includes('/api/v1/employees/me'));
  assert.ok(requested.includes('/api/v1/payroll/my-salary'));
  assert.ok(requested.includes('/api/v1/payroll/my-payslips'));
  await page.goto(`${BASE_URL}/ess/leave-apply`);
  await page.locator('select').first().selectOption('leave-type-a');
  const dateInputs = page.locator('input[type="date"]');
  await dateInputs.nth(0).fill('2027-01-05');
  await dateInputs.nth(1).fill('2027-01-06');
  await page.locator('textarea').fill('Annual leave');
  await page.getByRole('button', { name: 'Submit request' }).click();
  await page.getByText('Your request was submitted successfully.', { exact: false }).waitFor({ state: 'visible' });
  assert.deepEqual(leaveSubmission, {
    leaveTypeId: 'leave-type-a', fromDate: '2027-01-05', toDate: '2027-01-06',
    reason: 'Annual leave', dayType: 'full',
  });

  // Employee self-service compliance: read and save the employee's own TDS declaration.
  await page.goto(`${BASE_URL}/compliance/tds`);
  await page.getByRole('button', { name: /Investment Declaration/ }).click();
  await page.getByText(/Investment Declaration —/).waitFor({ state: 'visible' });
  await page.locator('input[type="radio"][value="old"]').check();
  await page.getByPlaceholder('15000').fill('18000');
  await page.getByPlaceholder('ABCDE1234F').fill('ABCDE1234F');
  await page.getByPlaceholder('EPF + PPF + ELSS + LIC + Tuition...').fill('150000');
  await page.getByRole('button', { name: 'Save Declaration' }).click();
  await page.getByText('Declaration saved!', { exact: true }).waitFor({ state: 'visible' });
  assert.ok(requested.includes('/api/v1/compliance/tds/declaration'));
  assert.equal(tdsDeclarationSubmission?.regime, 'old');
  assert.match(tdsDeclarationSubmission?.financialYear || '', /^\\d{4}-\\d{4}$/);
  assert.equal(tdsDeclarationSubmission?.hraRent, '18000');
  assert.equal(tdsDeclarationSubmission?.landlordPan, 'ABCDE1234F');
  assert.equal(tdsDeclarationSubmission?.section80c, '150000');

  assert.equal(requested.some((path) => path === '/api/v1/employees/00000000-0000-4000-8000-000000000102'), false);
  await context.close();
});
