'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const handlers = require('../modules/employees/employees.update-request');
const notifier = require('../modules/notifications/event-notifier.service');

function makeResponse() {
  return {
    statusCode: null,
    body: null,
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return body; },
  };
}

function makeRequest(overrides = {}) {
  return {
    db: {},
    params: { id: 'employee-a', requestId: 'request-a' },
    body: { personal: { firstName: 'Updated' } },
    ip: '127.0.0.1',
    user: {
      id: 'user-a',
      employeeId: 'employee-a',
      companyId: 'company-a',
      centralTenantId: 'tenant-a',
    },
    ...overrides,
  };
}

test('employee update request submission is bound to the authenticated employee', async () => {
  let employeeLookup = false;
  let requestInsert = false;
  const req = makeRequest({
    params: { id: 'employee-b' },
    db: {
      employees: { findFirst: async () => { employeeLookup = true; return { id: 'employee-b' }; } },
      audit_logs: { create: async () => { requestInsert = true; } },
    },
  });
  const res = makeResponse();

  await handlers.submit(req, res);

  assert.equal(res.statusCode, 403);
  assert.equal(employeeLookup, false);
  assert.equal(requestInsert, false);
});

test('employee update approval claims the request and updates the employee in one transaction', async () => {
  const order = [];
  const notifications = [];
  const originalNotify = notifier.notifyEmployeeUpdateRequestDecision;
  notifier.notifyEmployeeUpdateRequestDecision = async (payload) => { notifications.push(payload); };
  const tx = {
    audit_logs: {
      findFirst: async ({ where }) => {
        order.push('find-request');
        assert.deepEqual(where, { id: 'request-a', company_id: 'company-a', action: 'update_request' });
        return {
          id: 'request-a', record_id: 'employee-a',
          new_values: JSON.stringify({ personal: { firstName: 'Updated' }, _meta: { status: 'pending' } }),
        };
      },
      updateMany: async ({ where, data }) => {
        order.push('claim-request');
        assert.deepEqual(where, { id: 'request-a', company_id: 'company-a', action: 'update_request' });
        assert.equal(data.action, 'update_approved');
        return { count: 1 };
      },
    },
    employees: {
      updateMany: async ({ where, data }) => {
        order.push('update-employee');
        assert.deepEqual(where, { id: 'employee-a', company_id: 'company-a', deleted_at: null });
        assert.deepEqual(data, { first_name: 'Updated' });
        return { count: 1 };
      },
    },
  };
  const req = makeRequest({
    db: {
      $transaction: async (callback) => {
        order.push('begin');
        const result = await callback(tx);
        order.push('commit');
        return result;
      },
    },
  });
  const res = makeResponse();

  try {
    await handlers.approve(req, res);
    assert.equal(res.statusCode, 200);
    assert.deepEqual(order, ['begin', 'find-request', 'claim-request', 'update-employee', 'commit']);
    assert.equal(notifications.length, 1);
    assert.equal(notifications[0].decision, 'approved');
  } finally {
    notifier.notifyEmployeeUpdateRequestDecision = originalNotify;
  }
});

test('employee update approval rolls back its request claim if the employee no longer exists', async () => {
  const order = [];
  const originalNotify = notifier.notifyEmployeeUpdateRequestDecision;
  let notified = false;
  notifier.notifyEmployeeUpdateRequestDecision = async () => { notified = true; };
  const tx = {
    audit_logs: {
      findFirst: async () => ({
        id: 'request-a', record_id: 'employee-a',
        new_values: JSON.stringify({ personal: { firstName: 'Updated' } }),
      }),
      updateMany: async () => { order.push('claim-request'); return { count: 1 }; },
    },
    employees: { updateMany: async () => ({ count: 0 }) },
  };
  const req = makeRequest({
    db: {
      $transaction: async (callback) => {
        try {
          const result = await callback(tx);
          order.push('commit');
          return result;
        } catch (error) {
          order.push('rollback');
          throw error;
        }
      },
    },
  });
  const res = makeResponse();

  try {
    await handlers.approve(req, res);
    assert.equal(res.statusCode, 404);
    assert.deepEqual(order, ['claim-request', 'rollback']);
    assert.equal(notified, false);
  } finally {
    notifier.notifyEmployeeUpdateRequestDecision = originalNotify;
  }
});

test('only one concurrent decision can claim a pending employee update request', async () => {
  let pending = true;
  let employeeWrites = 0;
  const originalNotify = notifier.notifyEmployeeUpdateRequestDecision;
  notifier.notifyEmployeeUpdateRequestDecision = async () => {};
  const req = makeRequest({
    db: {
      $transaction: async (callback) => callback({
        audit_logs: {
          findFirst: async () => ({
            id: 'request-a', record_id: 'employee-a',
            new_values: JSON.stringify({ personal: { firstName: 'Updated' } }),
          }),
          updateMany: async () => {
            if (!pending) return { count: 0 };
            pending = false;
            return { count: 1 };
          },
        },
        employees: { updateMany: async () => { employeeWrites += 1; return { count: 1 }; } },
      }),
    },
  });
  const first = makeResponse();
  const second = makeResponse();

  try {
    await Promise.all([handlers.approve(req, first), handlers.approve(req, second)]);
    assert.deepEqual([first.statusCode, second.statusCode].sort(), [200, 409]);
    assert.equal(employeeWrites, 1);
  } finally {
    notifier.notifyEmployeeUpdateRequestDecision = originalNotify;
  }
});

