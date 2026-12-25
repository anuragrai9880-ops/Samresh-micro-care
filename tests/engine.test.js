const test = require('node:test');
const assert = require('node:assert');
const E = require('../js/engine.js');

const R = n => n * 100; // rupees to paise
const loan = over => ({ principal: R(10000), date: '2026-01-01', rate: 2, ratePeriod: 'month', method: 'simple', term: 0, ...over });
const pay = (date, rupees, mode = 'cash') => ({ id: date + rupees, date, amount: R(rupees), mode });

test('month arithmetic clamps to month end', () => {
  assert.equal(E.addMonths('2026-01-31', 1), '2026-02-28');
  assert.equal(E.addMonths('2026-01-31', 2), '2026-03-31');
  assert.equal(E.monthsBetween('2026-01-31', '2026-02-28'), 1);
});

test('one month of 2% on 10,000 is 200', () => {
  const s = E.summarize(loan(), [], '2026-02-01');
  assert.equal(s.interestOutstanding, R(200));
  assert.equal(s.overdue, 0); // due today is not yet late
  assert.deepEqual(s.nextDue, { date: '2026-02-01', amount: R(200) });
});

test('payment clears interest first, then principal', () => {
  const s = E.summarize(loan(), [pay('2026-02-01', 5200)], '2026-03-01');
  assert.equal(s.interestPaid, R(200));
  assert.equal(s.principalOutstanding, R(5000));
  assert.equal(s.interestOutstanding, R(100));
});

test('paying on the due date moves the next due date on a month', () => {
  const s = E.summarize(loan(), [pay('2026-02-01', 200)], '2026-02-01');
  assert.deepEqual(s.nextDue, { date: '2026-03-01', amount: R(200) });
});

test('yearly rate is divided by twelve', () => {
  assert.equal(E.summarize(loan({ rate: 24, ratePeriod: 'year' }), [], '2026-02-01').interestOutstanding, R(200));
});

test('unpaid interest becomes overdue after its date', () => {
  const s = E.summarize(loan(), [], '2026-03-10');
  assert.equal(s.overdue, R(400));
  assert.equal(s.daysLate, 37);
});

test('principal is overdue after the due date', () => {
  const s = E.summarize(loan({ term: 2 }), [], '2026-03-02');
  assert.equal(s.overdue, s.outstanding);
});

test('full repayment closes the loan and reports extra money', () => {
  const s = E.summarize(loan(), [pay('2026-02-01', 10300)], '2026-05-01');
  assert.ok(s.closed);
  assert.equal(s.excess, R(100));
  assert.equal(s.nextDue, null);
});

test('flat rate: 12,000 at 2% for 12 months', () => {
  const l = loan({ principal: R(12000), method: 'flat', term: 12 });
  const rows = E.buildSchedule(l);
  assert.equal(rows.reduce((a, r) => a + r.principal, 0), R(12000));
  assert.equal(rows.reduce((a, r) => a + r.interest, 0), R(2880));
  const s = E.summarize(l, [pay('2026-02-01', 1240)], '2026-03-15');
  assert.equal(s.overdue, R(1240));
  assert.deepEqual(s.dues.map(d => d.met), [true, false]);
});

test('EMI schedule repays exactly the principal', () => {
  const l = loan({ principal: R(100000), method: 'reducing', rate: 12, ratePeriod: 'year', term: 12 });
  const rows = E.buildSchedule(l);
  assert.equal(rows.reduce((a, r) => a + r.principal, 0), R(100000));
  assert.ok(Math.abs(rows[0].principal + rows[0].interest - 888488) <= 100);
});

test('a waiver reduces what is owed but is not money received', () => {
  const s = E.summarize(loan(), [pay('2026-02-01', 10000), pay('2026-02-01', 200, 'waiver')], '2026-02-01');
  assert.ok(s.closed);
  assert.equal(s.received, R(10000));
  assert.equal(s.waived, R(200));
});

test('daily collection: 10,000 given, 12,000 over 100 days', () => {
  const l = loan({ method: 'total', freq: 'day', term: 100, total: R(12000), rate: 0 });
  const rows = E.buildSchedule(l);
  assert.equal(rows.length, 100);
  assert.equal(rows[0].date, '2026-01-02');
  assert.equal(rows[0].principal + rows[0].interest, R(120));
  assert.equal(rows.reduce((a, r) => a + r.principal + r.interest, 0), R(12000));
  const s = E.summarize(l, [pay('2026-01-02', 120)], '2026-01-04');
  assert.equal(s.overdue, R(120));
  assert.equal(s.dueNow, R(240));
});

test('daily collection can skip Sundays', () => {
  // 3 January 2026 is a Saturday.
  const l = loan({ date: '2026-01-03', method: 'total', freq: 'day', term: 2, total: R(11000), skipSunday: true });
  assert.deepEqual(E.buildSchedule(l).map(r => r.date), ['2026-01-05', '2026-01-06']);
});

test('uneven totals are collected in whole rupees and add up exactly', () => {
  const rows = E.buildSchedule(loan({ method: 'total', freq: 'week', term: 7, total: R(11000) }));
  assert.ok(rows.slice(0, -1).every(r => (r.principal + r.interest) % 100 === 0));
  assert.ok(rows.every(r => r.principal >= 0 && r.interest >= 0));
  assert.equal(rows.reduce((a, r) => a + r.principal, 0), R(10000));
  assert.equal(rows.reduce((a, r) => a + r.interest, 0), R(1000));
});

test('flat rate on a weekly loan charges for the days it runs', () => {
  const rows = E.buildSchedule(loan({ method: 'flat', freq: 'week', term: 15 }));
  assert.equal(rows.reduce((a, r) => a + r.interest, 0), R(700)); // 105 days = 3.5 months at 2%
});

test('amount due now on a monthly balance loan does not count arrears twice', () => {
  assert.equal(E.summarize(loan(), [], '2026-03-01').dueNow, R(400));
});
