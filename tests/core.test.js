const test = require('node:test');
const assert = require('node:assert');
const C = require('../core.js');

test('month lengths, including leap year', () => {
  assert.equal(C.daysInMonth('2026-12'), 31);
  assert.equal(C.daysInMonth('2027-02'), 28);
  assert.equal(C.daysInMonth('2028-02'), 29);
  assert.equal(C.monthDates('2027-04').length, 30);
  assert.equal(C.addMonths('2026-12', 1), '2027-01');
});

test('alternate-day schedule carries across a 31-day month', () => {
  const c = { freq: 'alternate', startDate: '2026-12-01' };
  assert.equal(C.isDue(c, '2026-12-31'), true);
  assert.equal(C.isDue(c, '2027-01-01'), false);
  assert.equal(C.isDue(c, '2027-01-02'), true);
});

test('bill keeps old rates and carries the balance', () => {
  const entries = [
    { date: '2026-11-30', qty: 2, rate: 200 },
    { date: '2026-12-01', qty: 1.5, rate: 200 },
    { date: '2026-12-02', qty: 0, rate: 220 },
    { date: '2026-12-03', qty: 2, rate: 220 },
    { date: '2027-01-01', qty: 9, rate: 220 },
  ];
  const payments = [{ date: '2026-11-30', amount: 100 }, { date: '2026-12-05', amount: 500 }];
  assert.deepEqual(C.statement(entries, payments, '2026-12'),
    { days: 2, noMilk: 1, litres: 3.5, amount: 740, previous: 300, paid: 500, due: 540 });
});

test('farm day balance', () => {
  const r = C.farmDay({ buffalo: 120, cow: 60, goat: 5, home: 4, calves: 10, waste: 1,
    sales: [{ qty: 100, rate: 180 }, { qty: 70, rate: 180 }] });
  assert.deepEqual(r, { produced: 185, sold: 170, used: 15, left: 0, income: 30600 });
});

test('phone and CSV safety', () => {
  assert.equal(C.waNumber('0300-1234567'), '923001234567');
  assert.equal(C.waNumber('+92 300 1234567'), '923001234567');
  assert.equal(C.csvCell('=1+1'), '"\'=1+1"');
  assert.equal(C.csvCell('Ali "A"'), '"Ali ""A"""');
});
