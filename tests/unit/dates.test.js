const test = require('node:test');
const assert = require('node:assert');
const D = require('../../src/lib/dates.js');

test('questions about when the user can start', () => {
  for (const s of ['Available to Start (required)', 'Date available', 'Availability date', 'Earliest start date',
    'What is your earliest possible start date?', 'When can you start?', 'When would you be available to start?',
    'When are you available to start work?', 'Desired Start Date (MM/DD/YYYY)', 'Earliest date you can start'])
    assert.ok(D.isStartDate(s), s);
  for (const s of ['Start date', 'From', 'End date', 'Date', 'Available until', 'Date of birth', 'Graduation date',
    'When did you start?', 'Are you available to work weekends?'])
    assert.ok(!D.isStartDate(s), s);
});

test('date formats', () => {
  assert.equal(D.dateFormat('MM/DD/YYYY'), 'MM/DD/YYYY');
  assert.equal(D.dateFormat('Use dd.mm.yyyy please'), 'DD.MM.YYYY');
  assert.equal(D.dateFormat('yyyy-mm-dd'), 'YYYY-MM-DD');
  for (const s of ['', null, 'MM/YYYY', 'MM/MM/YYYY', 'Select a date']) assert.equal(D.dateFormat(s), null);
  assert.equal(D.formatDate('2026-02-01', 'M/D/YYYY'), '2/1/2026');
  assert.equal(D.formatDate('2026-02-01', 'DD.MM.YYYY'), '01.02.2026');
});

test('only complete, real dates are read', () => {
  assert.equal(D.parseDate('2/1/2026', 'MM/DD/YYYY'), '2026-02-01');
  assert.equal(D.parseDate('01.02.2026', 'DD.MM.YYYY'), '2026-02-01');
  for (const s of ['', '02/30/2026', '13/01/2026', '02/01', '02/01/20', '--'])
    assert.equal(D.parseDate(s, 'MM/DD/YYYY'), null, s);
});

test('start date is today unless a later one is saved', () => {
  assert.equal(D.toIso(new Date(2026, 0, 5, 23, 59)), '2026-01-05');
  assert.equal(D.startDate(undefined, '2026-12-16'), '2026-12-16');
  assert.equal(D.startDate('2026-12-01', '2026-12-16'), '2026-12-16');
  assert.equal(D.startDate('2027-01-10', '2026-12-16'), '2027-01-10');
});
