'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { escapeCsvCell } = require('../shared/utils/csvSafety');

test('CSV encoder quotes ordinary values and escapes embedded quotes', () => {
  assert.equal(escapeCsvCell('John "Jay" Doe'), '"John ""Jay"" Doe"');
  assert.equal(escapeCsvCell('EMP-1001'), '"EMP-1001"');
  assert.equal(escapeCsvCell(null), '""');
});

test('CSV encoder neutralizes formula-leading spreadsheet values', () => {
  for (const value of ['=1+1', '+SUM(A1:A2)', '-2+3', '@SUM(A1)', '  =cmd|...']) {
    assert.equal(escapeCsvCell(value).startsWith('"\''), true, value);
  }
});

test('CSV encoder neutralizes tab and newline-prefixed values', () => {
  for (const value of ['\t=1+1', '\r=1+1', '\n=1+1']) {
    assert.equal(escapeCsvCell(value).startsWith('"\''), true, JSON.stringify(value));
  }
});

test('CSV encoder preserves non-formula leading punctuation and whitespace', () => {
  assert.equal(escapeCsvCell('  John Doe'), '"  John Doe"');
  assert.equal(escapeCsvCell('john+doe@example.com'), '"john+doe@example.com"');
});
