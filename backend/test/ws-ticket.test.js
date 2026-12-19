'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { issueTicket, consumeTicket } = require('../shared/utils/wsTicket');

test('WebSocket ticket storage uses an expiring atomic one-time Redis claim', () => {
  const source = fs.readFileSync(path.join(__dirname, '../shared/utils/wsTicket.js'), 'utf8');
  assert.match(source, /set\([^\n]*'PX',\s*TICKET_TTL_MS,\s*'NX'\)/);
  assert.match(source, /redis\.call\('GET',\s*KEYS\[1\]\)/);
  assert.match(source, /redis\.call\('DEL',\s*KEYS\[1\]\)/);
  assert.match(source, /JSON\.stringify\(\{ userId, tenantId, companyId \}\)/);
});

test('WebSocket ticket refuses identities without a verified tenant and company', async () => {
  await assert.rejects(
    issueTicket({ userId: 'platform-admin', tenantId: null, companyId: null }),
    /tenantId and companyId are required/
  );
});

test('WebSocket ticket refuses missing or invalid user, tenant and company identity', async () => {
  await assert.rejects(issueTicket(), /userId is required/);
  await assert.rejects(issueTicket({ userId: 'user-a', tenantId: '' }), /tenantId and companyId are required/);
  await assert.rejects(issueTicket({ userId: 'user-a', companyId: '' }), /tenantId and companyId are required/);
  assert.equal(await consumeTicket(''), null);
  assert.equal(await consumeTicket(null), null);
});
