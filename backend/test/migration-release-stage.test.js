'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const backendRoot = path.resolve(__dirname, '..');
const repositoryRoot = path.resolve(backendRoot, '..');

const railwayConfigs = [
  {
    name: 'repository Railway config',
    file: path.join(repositoryRoot, 'railway.json'),
    expectedPreDeploy: /cd backend && npm run migrate:release/,
    expectedStart: /cd backend && node server\.js/,
  },
  {
    name: 'backend Railway config',
    file: path.join(backendRoot, 'railway.json'),
    expectedPreDeploy: /npm run migrate:release/,
    expectedStart: /node server\.js/,
  },
];

for (const config of railwayConfigs) {
  test(`${config.name} runs the migration in the pre-deploy phase, not application startup`, () => {
    const parsed = JSON.parse(fs.readFileSync(config.file, 'utf8'));
    const deploy = parsed.deploy || {};
    assert.match(deploy.preDeployCommand || '', config.expectedPreDeploy);
    assert.match(deploy.startCommand || '', config.expectedStart);
    assert.doesNotMatch(
      deploy.startCommand || '',
      /migrate:release|apply_canonical_schema_migration|migrate-deploy|prisma migrate/i
    );
  });
}

test('Procfile exposes a one-time release process and a migration-free web process', () => {
  const procfile = fs.readFileSync(path.join(backendRoot, 'Procfile'), 'utf8');
  assert.match(procfile, /^release: npm run migrate:release$/m);
  assert.match(procfile, /^web: node server\.js$/m);
  assert.doesNotMatch(procfile.match(/^web:.*$/m)?.[0] || '', /migration|migrate/i);
});


test('release migration script runs Central first and then all ready Operational tenant targets', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(backendRoot, 'package.json'), 'utf8'));
  assert.match(pkg.scripts['migrate:release'] || '', /migration-runner\.js --target=central/);
  assert.match(pkg.scripts['migrate:release'] || '', /migrate-all-operational\.js/);
});
