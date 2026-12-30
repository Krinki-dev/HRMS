'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const roles = require('../modules/roles/roles.service');

test('sensitive permission actions are available in role templates with least-privilege grants', () => {
  const templates = new Map(roles.getTemplates().map((template) => [template.name, template.permissions]));
  const superAdmin = templates.get('Super Admin');
  const hrAdmin = templates.get('HR Admin');
  const manager = templates.get('Manager');
  const employee = templates.get('Employee');
  const accountant = templates.get('Accountant');
  const recruiter = templates.get('Recruiter');

  assert.equal(superAdmin.employees.view_sensitive, true);
  assert.equal(superAdmin.employees.edit_sensitive, true);
  assert.equal(superAdmin.employees.export_sensitive, true);
  assert.equal(superAdmin.employees.verify_documents, true);
  assert.equal(superAdmin.recruitment.view_sensitive, true);
  assert.equal(superAdmin.payroll.approve_asset_recovery, true);
  assert.equal(hrAdmin.employees.view_sensitive, true);
  assert.equal(hrAdmin.employees.edit_sensitive, true);
  assert.equal(hrAdmin.employees.verify_documents, true);
  assert.equal(hrAdmin.employees.export_sensitive, false);
  assert.equal(hrAdmin.recruitment.view_sensitive, true);
  assert.equal(accountant.employees.view_sensitive, true);
  assert.equal(accountant.employees.export_sensitive, true);
  assert.equal(accountant.employees.edit_sensitive, false);
  assert.equal(accountant.payroll.approve_asset_recovery, true);
  assert.equal(hrAdmin.payroll.approve_asset_recovery, false);
  assert.equal(manager.payroll.approve_asset_recovery, false);
  assert.equal(employee.payroll.approve_asset_recovery, false);
  assert.equal(recruiter.recruitment.view_sensitive, true);
  assert.equal(manager.employees.view_sensitive, false);
  assert.equal(manager.employees.edit_sensitive, false);
  assert.equal(employee.employees.view_sensitive, false);
  assert.equal(employee.employees.export_sensitive, false);
});

test('Roles UI exposes applicable sensitive controls and base permission coupling', () => {
  const ui = fs.readFileSync(path.join(__dirname, '../../frontend/src/pages/settings/RolesPage.jsx'), 'utf8');
  for (const action of ['view_sensitive', 'edit_sensitive', 'export_sensitive', 'verify_documents', 'approve_asset_recovery']) {
    assert.ok(ui.includes(`id: '${action}'`), `missing UI action ${action}`);
  }
  assert.match(ui, /modules: \['employees', 'recruitment'\]/);
  assert.match(ui, /baseAction: 'view'/);
  assert.match(ui, /baseAction: 'edit'/);
  assert.match(ui, /baseAction: 'export'/);
  assert.match(ui, /actionsForModule\(m\.id\)/);
});

test('seed explicitly provisions sensitive permissions to intended built-in roles', () => {
  const seed = fs.readFileSync(path.join(__dirname, '../prisma/seed.js'), 'utf8');
  assert.match(seed, /'Super Admin': \{[\s\S]*?view_sensitive: true[\s\S]*?edit_sensitive: true[\s\S]*?export_sensitive: true[\s\S]*?verify_documents: true/);
  assert.match(seed, /'HR Admin': \{[\s\S]*?view_sensitive: true[\s\S]*?edit_sensitive: true[\s\S]*?verify_documents: true/);
  assert.match(seed, /Accountant: \{[\s\S]*?view_sensitive: true[\s\S]*?export_sensitive: true/);
  assert.match(seed, /const sensitiveDefaults = \{[\s\S]*?view_sensitive: false[\s\S]*?edit_sensitive: false[\s\S]*?export_sensitive: false[\s\S]*?verify_documents: false/);
});
