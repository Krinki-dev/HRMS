'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const nodemailer = require('nodemailer');
const configService = require('../modules/notifications/notification.config.service');

test('notification config save updates only the row still owned by the authenticated company', async () => {
  const calls = [];
  const db = {
    notification_config: {
      findFirst: async (args) => {
        calls.push({ type: 'find', args });
        return { id: 'config-a', company_id: 'company-a' };
      },
      updateMany: async (args) => {
        calls.push({ type: 'update', args });
        return { count: 1 };
      },
    },
  };

  const result = await configService.saveConfig(db, 'company-a', {
    emailHost: 'smtp.example.test',
    emailUser: 'hr@example.test',
    emailPort: 587,
  });

  assert.deepEqual(result, { count: 1 });
  assert.deepEqual(calls[0], {
    type: 'find',
    args: { where: { company_id: 'company-a' } },
  });
  assert.deepEqual(calls[1].args.where, { id: 'config-a', company_id: 'company-a' });
  assert.equal(calls[1].args.data.email_host, 'smtp.example.test');
  assert.equal(calls[1].args.data.email_user, 'hr@example.test');
});

test('notification config save rejects a row reassigned to another company without mutating it', async () => {
  const calls = [];
  const db = {
    notification_config: {
      findFirst: async () => ({ id: 'config-b', company_id: 'company-a' }),
      updateMany: async (args) => {
        calls.push(args);
        return { count: 0 };
      },
    },
  };

  await assert.rejects(
    () => configService.saveConfig(db, 'company-a', { emailHost: 'smtp.example.test' }),
    { message: 'NOTIFICATION_CONFIG_NOT_FOUND' },
  );
  assert.equal(calls.length, 1);
  assert.deepEqual(calls[0].where, { id: 'config-b', company_id: 'company-a' });
});

test('notification config update helper requires authenticated company context', async () => {
  let writes = 0;
  const db = {
    notification_config: {
      updateMany: async () => {
        writes++;
        return { count: 1 };
      },
    },
  };

  await assert.rejects(
    () => configService.updateConfig(db, null, 'config-a', { email_verified: true }),
    { message: 'COMPANY_CONTEXT_REQUIRED' },
  );
  assert.equal(writes, 0);
});

test('notification config update helper binds ID and company in one conditional write', async () => {
  const calls = [];
  const db = {
    notification_config: {
      updateMany: async (args) => {
        calls.push(args);
        return { count: 1 };
      },
    },
  };

  await configService.updateConfig(db, 'company-a', 'config-a', { email_verified: true });
  assert.deepEqual(calls, [{
    where: { id: 'config-a', company_id: 'company-a' },
    data: { email_verified: true },
  }]);
});

test('notification test-email does not mark a reassigned config verified', async () => {
  const originalCreateTransport = nodemailer.createTransport;
  let sent = false;
  const calls = [];
  nodemailer.createTransport = () => ({
    verify: async () => true,
    close: () => {},
    sendMail: async () => {
      sent = true;
      return { messageId: 'stubbed-message' };
    },
  });

  const db = {
    notification_config: {
      findFirst: async () => ({
        id: 'config-a',
        company_id: 'company-a',
        email_host: 'smtp.example.test',
        email_user: 'hr@example.test',
        email_from: 'hr@example.test',
        email_port: 587,
        email_ssl: false,
        email_pass_enc: null,
      }),
      updateMany: async (args) => {
        calls.push(args);
        return { count: 0 };
      },
    },
  };

  try {
    await assert.rejects(
      () => configService.sendTestEmail(db, 'company-a', 'recipient@example.test'),
      { message: 'NOTIFICATION_CONFIG_NOT_FOUND' },
    );
  } finally {
    nodemailer.createTransport = originalCreateTransport;
  }

  assert.equal(sent, true);
  assert.equal(calls.length, 1);
  assert.deepEqual(calls[0].where, { id: 'config-a', company_id: 'company-a' });
});

test('notification config service reads and writes fail closed without company context', async () => {
  let calls = 0;
  const db = {
    notification_config: {
      findFirst: async () => {
        calls++;
        return null;
      },
      create: async () => {
        calls++;
      },
      updateMany: async () => {
        calls++;
        return { count: 1 };
      },
    },
  };

  await assert.rejects(() => configService.getConfig(db, null), { message: 'COMPANY_CONTEXT_REQUIRED' });
  await assert.rejects(() => configService.saveConfig(db, null, {}), { message: 'COMPANY_CONTEXT_REQUIRED' });
  await assert.rejects(() => configService.sendTestEmail(db, null, 'recipient@example.test'), { message: 'COMPANY_CONTEXT_REQUIRED' });
  assert.equal(calls, 0);
});

test('mounted notification routes delegate config writes to the company-bound service', () => {
  const root = path.join(__dirname, '../modules/notifications');
  const mountedRoutes = fs.readFileSync(path.join(root, 'notifications.routes.js'), 'utf8');
  const configRoutes = fs.readFileSync(path.join(root, 'notification.routes.js'), 'utf8');
  const configServiceSource = fs.readFileSync(path.join(root, 'notification.config.service.js'), 'utf8');

  assert.match(mountedRoutes, /configService\.saveConfig\(db, companyId, req\.body\)/);
  assert.match(mountedRoutes, /configService\.updateConfig\(db, companyId, cfg\.id/);
  assert.doesNotMatch(mountedRoutes, /notification_config\.update\(/);
  assert.match(configRoutes, /configService\.saveConfig\(req\.db, req\.user\.companyId, req\.body\)/);
  assert.match(configRoutes, /configService\.sendTestEmail\(req\.db, req\.user\.companyId, toEmail\)/);
  assert.doesNotMatch(configRoutes, /notification_config\.update\(/);
  assert.doesNotMatch(configServiceSource, /notification_config\.update\(/);
  assert.match(configServiceSource, /where: \{ id: configId, company_id: companyId \}/);
});
