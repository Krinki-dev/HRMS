import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const appSource = await readFile(new URL('../src/App.jsx', import.meta.url), 'utf8');
const layoutSource = await readFile(new URL('../src/components/admin/AdminLayout.jsx', import.meta.url), 'utf8');
const clientDetailSource = await readFile(new URL('../src/pages/admin/AdminClientDetail.jsx', import.meta.url), 'utf8');
const adminApiSource = await readFile(new URL('../src/services/adminApi.js', import.meta.url), 'utf8');

test('every Platform Admin sidebar destination is registered inside the guarded admin route group', () => {
  const destinations = [...layoutSource.matchAll(/path:\s*'\/admin\/([^']+)'/g)]
    .map((match) => match[1]);

  assert.ok(destinations.length > 0, 'Platform Admin sidebar must expose destinations');
  const adminStart = appSource.indexOf('<Route path="/admin"');
  const adminEnd = appSource.indexOf('</Route>', adminStart);
  assert.ok(adminStart >= 0 && adminEnd > adminStart, 'Platform Admin route group must exist');
  const adminRouteBlock = appSource.slice(adminStart, adminEnd);

  for (const destination of destinations) {
    const routeMatches = adminRouteBlock.match(new RegExp(`path=\\"${destination}\\"`, 'g')) || [];
    assert.equal(
      routeMatches.length,
      1,
      `Expected exactly one active Platform Admin route: /admin/${destination}`
    );
  }
});

test('Platform Admin layout is nested behind the Platform Admin route guard', () => {
  assert.ok(
    appSource.includes('<Route path="/admin" element={<RequirePlatformAdmin><AdminLayout /></RequirePlatformAdmin>}>'),
    'Platform Admin layout must remain protected by RequirePlatformAdmin'
  );
});

test('Platform Admin logout redirects to the registered login route', () => {
  assert.match(layoutSource, /logout\(\);\s*navigate\('\/login'\);/);
  assert.doesNotMatch(layoutSource, /navigate\('\/admin\/login'\)/);
});

test('backup retention legal-hold UI is wired to the Platform Admin API client', () => {
  assert.match(clientDetailSource, /key: 'retention', label: 'Backup retention'/);
  assert.match(clientDetailSource, /adminApi\.listBackupRetentionHolds\(id\)/);
  assert.match(clientDetailSource, /adminApi\.placeBackupRetentionHold\(id/);
  assert.match(clientDetailSource, /adminApi\.releaseBackupRetentionHold\(id/);
  assert.match(clientDetailSource, /Place a tenant-wide backup retention hold\?/);
  assert.match(adminApiSource, /listBackupRetentionHolds:/);
  assert.match(adminApiSource, /placeBackupRetentionHold:/);
  assert.match(adminApiSource, /releaseBackupRetentionHold:/);
});
