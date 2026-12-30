'use strict';

function easterSunday(year) {
  if (!Number.isInteger(year) || year < 1900 || year > 2200) throw new Error('INVALID_HOLIDAY_YEAR');
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return new Date(Date.UTC(year, month - 1, day));
}

function isoDate(date) {
  return date.toISOString().slice(0, 10);
}

function getIndianHolidayCandidates(year) {
  if (!Number.isInteger(year) || year < 1900 || year > 2200) throw new Error('INVALID_HOLIDAY_YEAR');
  const holidays = [
    { name: 'New Year\'s Day', date: `${year}-01-01`, type: 'optional', recurringYearly: true },
    { name: 'Republic Day', date: `${year}-01-26`, type: 'national', recurringYearly: true },
    { name: 'Dr. Ambedkar Jayanti', date: `${year}-04-14`, type: 'optional', recurringYearly: true },
    { name: 'Labour Day', date: `${year}-05-01`, type: 'optional', recurringYearly: true },
    { name: 'Independence Day', date: `${year}-08-15`, type: 'national', recurringYearly: true },
    { name: 'Gandhi Jayanti', date: `${year}-10-02`, type: 'national', recurringYearly: true },
    { name: 'Christmas Day', date: `${year}-12-25`, type: 'optional', recurringYearly: true },
  ];
  const goodFriday = easterSunday(year);
  goodFriday.setUTCDate(goodFriday.getUTCDate() - 2);
  holidays.push({ name: 'Good Friday', date: isoDate(goodFriday), type: 'optional', recurringYearly: false });
  holidays.sort((left, right) => left.date.localeCompare(right.date));
  return {
    holidays,
    deferred: [
      { name: 'Holi', reason: 'Movable lunar festival; add only from a verified year-specific calendar.' },
      { name: 'Diwali', reason: 'Movable lunar festival; add only from a verified year-specific calendar.' },
      { name: 'State-specific holidays', reason: 'Requires the company/branch state and its authoritative annual notification.' },
    ],
  };
}
module.exports = { easterSunday, getIndianHolidayCandidates };
