import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const appSource = await readFile(new URL('../src/App.jsx', import.meta.url), 'utf8');
const layoutSource = await readFile(new URL('../src/components/admin/AdminLayout.jsx', import.meta.url), 'utf8');

test('every Platform Admin sidebar destination is registered in the active application router', () => {
  const destinations = [...layoutSource.matchAll(/path:\s*'\/admin\/([^']+)'/g)]
    .map((match) => match[1]);

  assert.ok(destinations.length > 0, 'Platform Admin sidebar must expose destinations');
  const routeLines = appSource.split('\n').filter((line) => line.includes('<Route'));
  for (const destination of destinations) {
    assert.ok(
      routeLines.some((line) => line.includes(`path="${destination}"`)),
      `Missing active Platform Admin route: /admin/${destination}`
    );
  }
});

test('Platform Admin layout is nested behind the Platform Admin route guard', () => {
  assert.ok(
    appSource.includes('<Route path="/admin" element={<RequirePlatformAdmin><AdminLayout /></RequirePlatformAdmin>}>'),
    'Platform Admin layout must remain protected by RequirePlatformAdmin'
  );
});
