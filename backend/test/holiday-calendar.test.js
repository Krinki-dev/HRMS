'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { easterSunday, getIndianHolidayCandidates } = require('../modules/settings/indianHolidayCalendar');

test('GAP-0170: Good Friday is calculated from the requested year', () => {
  assert.equal(easterSunday(2026).toISOString().slice(0, 10), '2026-04-05');
  assert.equal(easterSunday(2027).toISOString().slice(0, 10), '2027-03-28');
  const goodFriday = getIndianHolidayCandidates(2026).holidays.find((item) => item.name === 'Good Friday');
  assert.equal(goodFriday.date, '2026-04-03');
  assert.equal(goodFriday.type, 'optional');
  assert.equal(goodFriday.recurringYearly, false);
});

test('GAP-0170: only the three national fixed holidays receive national classification', () => {
  const names = getIndianHolidayCandidates(2027).holidays.filter((item) => item.type === 'national').map((item) => item.name);
  assert.deepEqual(names.sort(), ['Gandhi Jayanti', 'Independence Day', 'Republic Day']);
});

test('GAP-0170: lunar and state-specific dates are deferred rather than guessed', () => {
  const deferred = getIndianHolidayCandidates(2027).deferred;
  assert.deepEqual(deferred.map((item) => item.name), ['Holi', 'Diwali', 'State-specific holidays']);
  assert.ok(deferred.every((item) => item.reason.length > 0));
});

test('GAP-0170: invalid years are rejected', () => {
  assert.throws(() => getIndianHolidayCandidates(1800), { message: 'INVALID_HOLIDAY_YEAR' });
  assert.throws(() => easterSunday(2201), { message: 'INVALID_HOLIDAY_YEAR' });
});
