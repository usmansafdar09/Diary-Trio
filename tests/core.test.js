const test = require('node:test');
const assert = require('node:assert');
const C = require('../js/core.js');

test('two copies of the register keep both sets of marks', () => {
  const base = C.blank();
  base.customers.push({ id: 'a', name: 'Ali' });
  base.entries['a|2026-12-01|am|cow'] = { qty: 1, rate: 200 };
  const copy = () => structuredClone(base);
  const mine = copy(), theirs = copy();
  mine.entries['a|2026-12-02|am|cow'] = { qty: 2, rate: 200 };
  mine.customers.push({ id: 'b', name: 'Bilal' });
  theirs.entries['a|2026-12-03|am|cow'] = { qty: 3, rate: 200 };
  theirs.customers.push({ id: 'c', name: 'Chand' });
  delete theirs.entries['a|2026-12-01|am|cow'];
  const out = C.merge(base, mine, theirs);
  assert.deepEqual(Object.keys(out.entries).sort(), ['a|2026-12-02|am|cow', 'a|2026-12-03|am|cow']);
  assert.deepEqual(out.customers.map((c) => c.id).sort(), ['a', 'b', 'c']);
});

test('undo takes back my change only', () => {
  const before = C.blank(), after = C.blank();
  after.loads.push({ id: 'mine', qty: 1 });
  const now = structuredClone(after);
  now.loads.push({ id: 'other', qty: 2 });
  assert.deepEqual(C.merge(after, before, now).loads.map((l) => l.id), ['other']);
});

test('a backup is due a week after the first record or the last backup', () => {
  const S = C.blank();
  assert.equal(C.backupDue(S, '2026-12-22'), null);
  S.entries['a|2026-12-15|am|cow'] = { qty: 1, rate: 200 };
  assert.equal(C.backupDue(S, '2026-12-21'), null);
  assert.deepEqual(C.backupDue(S, '2026-12-22'), { days: 7, never: true });
  S.lastBackup = '2026-12-20';
  assert.equal(C.backupDue(S, '2026-12-22'), null);
  assert.deepEqual(C.backupDue(S, '2026-12-30'), { days: 10, never: false });
});

test('month lengths, including leap year', () => {
  assert.equal(C.daysInMonth('2026-12'), 31);
  assert.equal(C.daysInMonth('2027-02'), 28);
  assert.equal(C.daysInMonth('2028-02'), 29);
  assert.equal(C.addMonths('2026-12', 1), '2027-01');
});

test('alternate days carry across a 31-day month; away and not-started days are not due', () => {
  const c = { freq: 'alternate', startDate: '2026-12-01', awayFrom: '2027-01-04', awayTo: '2027-01-08' };
  assert.equal(C.isDue(c, '2026-12-31'), true);
  assert.equal(C.isDue(c, '2027-01-01'), false);
  assert.equal(C.isDue(c, '2027-01-02'), true);
  assert.equal(C.isDue(c, '2027-01-04'), false);
  assert.equal(C.isDue(c, '2027-01-10'), true);
  assert.equal(C.isDue(c, '2026-11-29'), false);
  assert.equal(C.isAway({ awayFrom: '2027-01-04', awayTo: '' }, '2027-06-01'), true);
});

test('unmarked days: only due days up to today', () => {
  const me = { freq: 'alternate', startDate: '2026-12-01' };
  assert.deepEqual(C.unmarkedDays(me, { '2026-12-03': { qty: 0 } }, '2026-12', '2026-12-07'), ['2026-12-01', '2026-12-05', '2026-12-07']);
});

test('bill keeps old rates, carries balance, counts a two-shift day once', () => {
  const entries = [
    { date: '2026-11-30', qty: 2, rate: 200 }, { date: '2026-12-01', qty: 1.5, rate: 200 },
    { date: '2026-12-02', qty: 0, rate: 220 }, { date: '2026-12-03', qty: 1, rate: 220 },
    { date: '2026-12-03', qty: 1, rate: 220 }, { date: '2027-01-01', qty: 9, rate: 220 }];
  const payments = [{ date: '2026-11-30', amount: 100 }, { date: '2026-12-05', amount: 500 }];
  assert.deepEqual(C.statement(entries, payments, '2026-12'),
    { days: 2, noMilk: 1, litres: 3.5, amount: 740, previous: 300, paid: 500, due: 540 });
  assert.equal(C.statement([{ date: '2026-12-01', qty: 100 / 220, rate: 220 }], [], '2026-12').amount, 100);
});

test('farm day balance over two milkings', () => {
  const r = C.farmDay({ am: { buffalo: 70, cow: 30, goat: 5 }, pm: { buffalo: 50, cow: 30 }, home: 4, calves: 10, waste: 1,
    sales: [{ qty: 100, rate: 180 }, { qty: 70, rate: 180 }] });
  assert.deepEqual(r, { am: 105, pm: 80, produced: 185, sold: 170, used: 15, left: 0, income: 30600 });
});

test('bill link round trip (Urdu name) and comparison', () => {
  const bill = { from: 'اکرم', to: 'Ali', month: '2026-12', days: { 1: 2, 2: 2, 3: 0, 4: 2 }, amount: 1440, previous: 0, paid: 0, due: 1440 };
  const got = C.decodeBill(C.encodeBill(bill));
  assert.deepEqual(got, bill);
  const mine = { '2026-12-01': { qty: 2 }, '2026-12-02': { qty: 1 }, '2026-12-05': { qty: 2 } };
  assert.deepEqual(C.compareBill(mine, got), [
    { date: '2026-12-02', mine: 1, rider: 2 }, { date: '2026-12-04', mine: null, rider: 2 }, { date: '2026-12-05', mine: 2, rider: null }]);
});

test('hostile or broken bill links are cleaned or rejected', () => {
  assert.equal(C.decodeBill('%%%'), null);
  assert.equal(C.decodeBill(C.encodeBill({ month: '<b>' })), null);
  const b = C.decodeBill(C.encodeBill({ month: '2026-12', from: { x: 1 }, days: { 1: '<img>', 99: 2, 2: -1, 3: 1 }, due: '<i>' }));
  assert.deepEqual(b.days, { 3: 1 });
  assert.equal(b.due, 0); assert.equal(b.from, '');
});

test('v1 data upgrades without losing milk or money', () => {
  const v1 = { v: 1, role: 'delivery', lang: 'ur', customers: [{ id: 'a1', name: 'Ali', area: '', phone: '', qty: 2, rate: 200, freq: 'daily', startDate: '2026-12-01', active: true }],
    entries: { 'a1|2026-12-01': { qty: 2, rate: 200 } }, payments: [{ id: 'p1', cid: 'a1', date: '2026-12-02', amount: 50 }],
    farm: { '2026-12-01': { buffalo: 10, cow: 5, goat: 0, home: 1, calves: 0, waste: 0, sales: [{ id: 's1', name: 'R', qty: 14, rate: 180 }] } },
    me: { supplier: 'R', qty: 1, rate: 220, entries: { '2026-12-01': { qty: 1, rate: 220 } }, payments: [{ id: 'm1', cid: 'me', date: '2026-12-01', amount: 5 }] } };
  const s = C.normalise(v1);
  assert.deepEqual(s.entries, { 'a1|2026-12-01|am|mix': { qty: 2, rate: 200 } });
  assert.deepEqual(s.customers[0].plan, [{ milk: 'mix', shift: 'am', qty: 2, rate: 200 }]);
  assert.equal(s.payments[0].amount, 50);
  assert.equal(C.farmDay(s.farm.days['2026-12-01']).left, 0);
  assert.equal(s.me.entries['2026-12-01'].qty, 1);
  assert.equal(s.me.payments[0].amount, 5);
  assert.deepEqual(C.normalise(JSON.parse(JSON.stringify(s))), s);      // stable when run again
  assert.equal(C.normalise({ v: 9 }), null);
  assert.equal(C.normalise({ v: 2, customers: [{ id: '"><img>', plan: [] }] }).customers.length, 0);
});

test('phone and CSV safety', () => {
  assert.equal(C.waNumber('0300-1234567'), '923001234567');
  assert.equal(C.waNumber('+92 300 1234567'), '923001234567');
  assert.equal(C.csvCell('=1+1'), '"\'=1+1"');
});

test('own milk is written on both sides, costs nothing in khata, and cancels out in profit', () => {
  const S = C.blank(), d = '2026-12-05';
  S.farm.days[d] = { ...C.emptyDay(), am: { buffalo: 100 }, sales: [{ id: 's1', name: 'Sajid', qty: 50, rate: 180 }] };
  S.loads.push({ id: 'l1', date: d, shift: 'am', farm: 'Other', qty: 10, rate: 170 });
  C.sendOwn(S, { id: 'o1', date: d, shift: 'am', qty: 40, rate: 180 });
  S.entries['h1|2026-12-05|am|buffalo'] = { qty: 50, rate: 240 };
  S.farm.costs.push({ id: 'c1', date: d, cat: 'feed', amount: 5000 }); S.costs.push({ id: 'c2', date: d, cat: 'petrol', amount: 500 });
  const b = C.business(S, '2026-12');
  assert.equal(b.profit, 50 * 240 + 50 * 180 - 1700 - 5000 - 500);
  assert.equal(b.sent, 40); assert.equal(b.soldRiders, 50); assert.equal(C.farmDay(S.farm.days[d]).left, 10);
  S.farm.days[d].sales[1].rate = 999;                       // internal rate must not change the total
  assert.equal(C.business(S, '2026-12').profit, b.profit);
  assert.equal(C.normalise(JSON.parse(JSON.stringify(S))).loads[1].own, true);
  C.removeOwn(S, 'o1');
  assert.equal(S.loads.length, 1); assert.equal(S.farm.days[d].sales.length, 1);
});

test('accounts: PIN is hashed, wrong PINs lock, roles link, old register is claimed once', async () => {
  const m = new Map(), store = { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), removeItem: (k) => m.delete(k) };
  m.set('dairytrio.v1', JSON.stringify({ v: 1, customers: [] }));
  const A = require('../js/accounts.js')(store, C);
  const p = await A.signup({ name: 'Ali', phone: '0300 1234567', pin: '482193', roles: ['farm'] });
  assert.ok(![...m.values()].join().includes('482193'));
  assert.equal(await A.verify(A.byPhone('+92 300 1234567'), '482193'), 'ok');
  for (let i = 0; i < 4; i++) assert.equal(await A.verify(A.get(p.id), '000000'), 'wrong');
  assert.equal(await A.verify(A.get(p.id), '000000'), 'locked');
  assert.equal(await A.verify(A.get(p.id), '482193'), 'locked');
  assert.deepEqual(A.addRoles(p.id, ['delivery', 'farm']).roles, ['farm', 'delivery']);
  assert.ok(A.oldRegister()); A.claimOld(p.id); assert.equal(A.oldRegister(), null);
  assert.equal(C.validPhone('0300123456'), false); assert.equal(C.validPhone('03001234567'), true);
});

// Deleting must leave nothing of that account behind, and nothing of anyone else's touched.
test('removing an account clears its records and only its records', () => {
  const Core = require('../js/core.js'), createAccounts = require('../js/accounts.js');
  const m = new Map();
  const store = { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), removeItem: (k) => m.delete(k) };
  m.set('dairytrio.people', JSON.stringify([{ id: 'a', roles: ['delivery'] }, { id: 'b', roles: ['me'] }]));
  for (const k of ['dairytrio.data.a', 'dairytrio.later.a', 'dairytrio.awayseen.a', 'dairytrio.data.b', 'dairytrio.v2']) m.set(k, '{}');
  m.set('dairytrio.claimed', 'a');
  createAccounts(store, Core).remove('a');
  assert.deepStrictEqual([...m.keys()].sort(), ['dairytrio.data.b', 'dairytrio.people']);
  assert.deepStrictEqual(JSON.parse(m.get('dairytrio.people')).map((p) => p.id), ['b']);
});

test('rider calendar counts homes still to write', () => {
  const S = C.blank();
  const home = (id, plan, extra) => ({ id, active: true, freq: 'daily', startDate: '2026-12-01', awayFrom: '', awayTo: '', plan, ...extra });
  const am = { milk: 'cow', shift: 'am', qty: 1, rate: 200 }, pm = { ...am, shift: 'pm' };
  S.customers = [home('a', [am]), home('b', [am, pm]), home('c', [am], { active: false }), home('d', [am], { awayFrom: '2026-12-02', awayTo: '2026-12-02' })];
  assert.deepEqual(C.roundDay(S, '2026-11-30'), { homes: 0, left: 0 });
  assert.deepEqual(C.roundDay(S, '2026-12-01'), { homes: 3, left: 3 });
  S.entries['a|2026-12-02|am|cow'] = { qty: 0, rate: 200 };       // "no milk" is written, so it is done
  S.entries['b|2026-12-02|am|cow'] = { qty: 1, rate: 200 };
  assert.deepEqual(C.roundDay(S, '2026-12-02'), { homes: 2, left: 1 });   // b still has its evening milk
  S.entries['b|2026-12-02|pm|cow'] = { qty: 1, rate: 200 };
  assert.deepEqual(C.roundDay(S, '2026-12-02'), { homes: 2, left: 0 });
});

test('a home sees the rider\'s marks where it wrote nothing, and keeps its own', () => {
  const mine = { '2026-12-01': { qty: 1, rate: 200 }, '2026-11-30': { qty: 1, rate: 200 } };
  const bill = { month: '2026-12', days: { 1: 2, 2: 2, 3: 0 }, amount: 880 };
  const days = C.homeDays(mine, bill);
  assert.deepEqual(days['2026-12-01'], { qty: 1, rate: 200 });
  assert.deepEqual(days['2026-12-02'], { qty: 2, rate: 220, rider: true });
  assert.equal(days['2026-12-03'].qty, 0);                          // the rider's "no milk" is not a blank
  assert.deepEqual(C.compareBill(days, bill), [{ date: '2026-12-01', mine: 1, rider: 2 }]);
  assert.equal(Object.keys(mine).length, 2);                        // nothing is written into the home's register
  assert.equal(C.homeDays(mine, undefined), mine);
});

test('milk sold with no load written is not shown as pure profit', () => {
  const S = C.blank(), give = (d, qty) => { S.entries[`a|2026-12-${d}|am|cow`] = { qty, rate: 220 }; };
  give('10', 10); give('11', 10);
  assert.equal(C.riderMonth(S, '2026-12').left, null);                              // no farm rate known: no figure
  S.loads.push({ id: 'x', date: '2026-12-11', shift: 'am', farm: 'F', qty: 12, rate: 180 });
  let m = C.riderMonth(S, '2026-12');
  assert.deepEqual([m.sales, m.bought, m.missing, m.guess, m.left], [4400, 2160, 10, 1800, 440]);   // spare milk on the 11th does not cover the 10th
  S.loads.push({ id: 'y', date: '2026-12-10', shift: 'am', farm: 'F', qty: 10, rate: 180 });
  m = C.riderMonth(S, '2026-12');
  assert.deepEqual([m.missing, m.guess, m.left], [0, 0, 440]);
});

test('removing a house takes only its own records', () => {
  const S = C.blank();
  S.customers = [{ id: 'a' }, { id: 'ab' }];
  S.entries = { 'a|2026-12-01|am|cow': { qty: 1, rate: 1 }, 'ab|2026-12-01|am|cow': { qty: 1, rate: 1 } };
  S.payments = [{ id: '1', cid: 'a' }, { id: '2', cid: 'ab' }];
  C.removeHouse(S, 'a');
  assert.deepEqual([S.customers.length, Object.keys(S.entries), S.payments.map((p) => p.id)], [1, ['ab|2026-12-01|am|cow'], ['2']]);
});

test('milk given in the other shift counts once', () => {
  const S = C.blank(), am = { milk: 'cow', shift: 'am', qty: 1, rate: 200 }, pm = { ...am, shift: 'pm' };
  const home = (id, plan) => ({ id, active: true, freq: 'daily', startDate: '2026-12-01', awayFrom: '', awayTo: '', plan });
  S.customers = [home('a', [am]), home('b', [am, pm])];
  for (const id of ['a', 'b']) S.entries[id + '|2026-12-02|pm|cow'] = { qty: 1, rate: 200 };
  assert.equal(C.writtenIn(S, S.customers[0], '2026-12-02', am), 'pm');
  assert.equal(C.writtenIn(S, S.customers[1], '2026-12-02', am), null);      // takes milk twice a day: morning is still open
  assert.deepEqual(C.roundDay(S, '2026-12-02'), { homes: 2, left: 1 });
});

test('the calendar tick survives changes to a house', () => {
  const S = C.blank(), day = '2026-12-02', item = (milk, shift, since) => ({ milk, shift, qty: 1, rate: 200, ...(since ? { since } : {}) });
  const c = { id: 'a', active: true, freq: 'daily', startDate: '2026-12-01', awayFrom: '', awayTo: '', plan: [item('buffalo', 'am')] };
  S.customers = [c]; S.entries['a|2026-12-02|am|buffalo'] = { qty: 1, rate: 200 };
  c.plan = [item('cow', 'am', '2026-12-02')];                                 // milk changed after marking
  assert.deepEqual(C.roundDay(S, day), { homes: 1, left: 0 });
  c.plan = [item('buffalo', 'am'), item('cow', 'pm', '2026-12-03')];          // evening milk added the next day
  assert.deepEqual(C.roundDay(S, day), { homes: 1, left: 0 });
  assert.deepEqual(C.roundDay(S, '2026-12-03'), { homes: 1, left: 1 });
  c.plan = [item('buffalo', 'am'), item('cow', 'am')];                        // two milks, one written: still open
  assert.equal(C.roundDay(S, day).left, 1);
  c.startDate = '2026-12-05';                                                 // marked before its first day
  assert.deepEqual(C.roundDay(S, day), { homes: 1, left: 0 });
  c.plan = [item('cow', 'am', '2026-12-02')];
  assert.equal(C.normalise(JSON.parse(JSON.stringify(S))).customers[0].plan[0].since, '2026-12-02');
});

test('an automatic backup holds the account and the register, and survives damage', () => {
  const S = C.blank();
  assert.equal(C.hasRecords(S), false);                                       // nothing to save yet
  S.customers.push({ id: 'a', name: 'Ali', phone: '', area: '', plan: [], freq: 'daily', startDate: '2026-12-01', active: true, awayFrom: '', awayTo: '' });
  S.entries['a|2026-12-01|am|cow'] = { qty: 1, rate: 200 }; S.role = 'delivery'; S.lang = 'ur';
  assert.equal(C.hasRecords(S), true);
  const person = { id: 'x', name: 'Rider', phone: '923001234567', roles: ['delivery', 'me'], salt: 's', hash: 'h' };
  const sent = JSON.parse(JSON.stringify(C.packBackup(person, { a: 'ready' }, S)));
  assert.equal(JSON.stringify(sent).includes('"hash"') || JSON.stringify(sent).includes('"salt"'), false);
  const back = C.openBackup(sent);
  assert.deepEqual([back.name, back.roles, back.links], ['Rider', ['delivery', 'me'], { a: 'ready' }]);
  assert.deepEqual(back.register.entries, S.entries);
  assert.equal(back.register.role, null);
  assert.equal(C.openBackup({}), null);
  assert.deepEqual(C.openBackup({ roles: 'x', links: [1], register: S }).roles, []);
  assert.equal(C.backupDue(S, '2026-12-30', '2026-12-28'), null);             // a fresh online copy is enough
  assert.deepEqual(C.backupDue(S, '2026-12-31', '2026-12-28'), { days: 3, never: false });
});

test('a home that is out can still get milk at another place', () => {
  const c = { id: 'a', active: true, freq: 'daily', startDate: '2026-12-01', awayFrom: '2026-12-10', awayTo: '2026-12-12', plan: [{ milk: 'cow', shift: 'am', qty: 1, rate: 200 }] };
  assert.equal(C.isDue(c, '2026-12-11'), false);
  c.dropNote = 'Reception';
  assert.equal(C.isDue(c, '2026-12-11'), true);
  assert.deepEqual(['2026-12-09', '2026-12-10', '2026-12-12', '2026-12-13'].map((k) => C.dropAt(c, k)), ['', 'Reception', 'Reception', '']);
  const S = C.blank(); S.customers = [c];
  assert.equal(C.normalise(JSON.parse(JSON.stringify(S))).customers[0].dropNote, 'Reception');
  assert.equal(C.dropAt({ ...c, awayFrom: '', awayTo: '' }, '2027-05-01'), 'Reception');      // no dates: always
});
