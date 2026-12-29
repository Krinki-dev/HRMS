'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { getModuleCapabilities } = require('../modules/platform/moduleCapabilities');

test('module capability inventory does not present incomplete modules as verified', () => {
  const inventory = getModuleCapabilities();
  assert.equal(inventory.overallCompletion, 'not_verified');
  assert.ok(inventory.modules.length >= 9);
  for (const module of inventory.modules) {
    assert.equal(module.completion, 'not_verified');
    assert.ok(['available', 'limited', 'unavailable', 'not_assessed'].includes(module.availability));
    assert.ok(Array.isArray(module.relatedGapIds));
  }
});

test('schema-only communication capability is explicitly unavailable', () => {
  const inventory = getModuleCapabilities();
  const communication = inventory.modules.find((module) => module.key === 'communication');
  assert.ok(communication);
  assert.equal(communication.availability, 'unavailable');
  assert.equal(communication.surfaces.api, 'not_mounted');
});
