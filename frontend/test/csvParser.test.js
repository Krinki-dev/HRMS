import test from 'node:test';
import assert from 'node:assert/strict';
import { parseCsvRecords } from '../src/utils/csvParser.js';

test('parses commas and escaped quotes inside quoted fields', () => {
  const result = parseCsvRecords('name,department\r\n"Doe, Jane","Research ""A"" team"');
  assert.deepEqual(result.records, [['name', 'department'], ['Doe, Jane', 'Research "A" team']]);
});

test('preserves line breaks inside quoted fields', () => {
  const result = parseCsvRecords('name,note\nRavi,"first line\nsecond line"');
  assert.deepEqual(result.records, [['name', 'note'], ['Ravi', 'first line\nsecond line']]);
});

test('handles UTF-8 BOM and CRLF line endings', () => {
  const result = parseCsvRecords('\uFEFFname,code\r\nRavi,E01\r\n');
  assert.deepEqual(result.records, [['name', 'code'], ['Ravi', 'E01']]);
});

test('rejects an unclosed quote', () => {
  assert.match(parseCsvRecords('name,note\nRavi,"unfinished').error, /not closed/);
});

test('rejects unexpected characters after a closing quote', () => {
  assert.match(parseCsvRecords('name,note\nRavi,"ok"x').error, /after a closing quote/);
});

test('pads short rows and rejects rows with extra columns', () => {
  assert.deepEqual(parseCsvRecords('a,b,c\n1,2').records, [['a', 'b', 'c'], ['1', '2', '']]);
  assert.match(parseCsvRecords('a,b\n1,2,3').error, /more columns/);
});
