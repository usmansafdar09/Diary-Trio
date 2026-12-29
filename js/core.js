// Pure register logic: no DOM, no storage. Kept separate so it can be tested in Node
// and reused unchanged when a server or native wrapper is added later.
(function (root) {
  'use strict';

  const pad = (n) => String(n).padStart(2, '0');

  // Always use LOCAL dates. toISOString() is UTC and would put a 2 a.m.
  // delivery in Pakistan (UTC+5) on the previous day.
  const dateKey = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const monthOf = (key) => key.slice(0, 7);
  const parseKey = (key) => {
    const [y, m, d] = key.split('-').map(Number);
    return new Date(y, m - 1, d || 1);
  };

  // Day 0 of the next month is the last day of this one (handles 28/29/30/31).
  const daysInMonth = (month) => {
    const [y, m] = month.split('-').map(Number);
    return new Date(y, m, 0).getDate();
  };
  const monthDates = (month) =>
    Array.from({ length: daysInMonth(month) }, (_, i) => `${month}-${pad(i + 1)}`);
  const addMonths = (month, n) => {
    const d = parseKey(month + '-01');
    d.setMonth(d.getMonth() + n);
    return monthOf(dateKey(d));
  };
  const addDays = (key, n) => {
    const d = parseKey(key);
    d.setDate(d.getDate() + n);
    return dateKey(d);
  };
  const round2 = (n) => Math.round((n + Number.EPSILON) * 100) / 100;

  /* ---------- schedule ---------- */
  // Not at home, and no milk wanted. With a place to leave it ("dropNote") the milk still comes.
  const isAway = (c, key) => !c.dropNote && !!c.awayFrom && key >= c.awayFrom && (!c.awayTo || key <= c.awayTo);
  // Where to leave the milk that day, or ''. Without dates the note always holds.
  const dropAt = (c, key) => (c.dropNote && (!c.awayFrom || key >= c.awayFrom) && (!c.awayTo || key <= c.awayTo) ? c.dropNote : '');

  // Used only to highlight, never to record: a register must contain only
  // what a person actually marked.
  function isDue(c, key) {
    if (c.startDate && key < c.startDate) return false;
    if (isAway(c, key)) return false;
    if (c.freq !== 'alternate') return true;
    return Math.round((parseKey(key) - parseKey(c.startDate)) / 86400000) % 2 === 0;
  }

  // Days milk was expected but nobody wrote anything down.
  const unmarkedDays = (person, entries, month, today) =>
    monthDates(month).filter((k) => k <= today && isDue(person, k) && !entries[k]);

  // Where one usual milk was written that day: its own shift, or the other one if it came early or late.
  // A home that takes the same milk in both shifts needs both written. Null: not written yet.
  // A milk the home does not usually take stands in for the usual one, so changing a home's milk
  // never reopens days already written.
  function writtenIn(S, c, key, p) {
    const has = (shift, milk) => S.entries[[c.id, key, shift, milk].join('|')], other = p.shift === 'am' ? 'pm' : 'am';
    if (has(p.shift, p.milk)) return p.shift;
    if (has(other, p.milk) && !c.plan.some((x) => x.shift === other && x.milk === p.milk)) return other;
    const unusual = (shift) => MILKS.some((m) => has(shift, m) && !c.plan.some((x) => x.milk === m));
    return unusual(p.shift) ? p.shift : unusual(other) && !c.plan.some((x) => x.shift === other) ? other : null;
  }
  // The usual milk as it stood that day: milk added later ("since") is not missing from earlier days.
  function planOn(c, key) {
    const then = c.plan.filter((p) => !p.since || key >= p.since);
    return then.length ? then : c.plan;
  }
  // Rider's calendar: homes with milk that day, and how many still have something unwritten.
  function roundDay(S, key) {
    const due = S.customers.filter((c) => c.active && c.plan.length && isDue(c, key));
    // A home written on a day it was not due still makes it a written day, not a blank one.
    const extra = S.customers.filter((c) => !due.includes(c) && SHIFTS.some((s) => MILKS.some((m) => S.entries[[c.id, key, s, m].join('|')])));
    return { homes: due.length + extra.length, left: due.filter((c) => planOn(c, key).some((p) => !writtenIn(S, c, key, p))).length };
  }

  /* ---------- money ---------- */
  // entries: [{date, qty, rate}]  payments: [{date, amount}]
  // Each entry carries its own rate, so a price rise never rewrites old bills.
  function statement(entries, payments, month) {
    let previous = 0, litres = 0, amount = 0, paid = 0;
    const byDay = {};                        // two deliveries in a day are still one day
    for (const e of entries) {
      const m = monthOf(e.date);
      if (m < month) previous += e.qty * e.rate;
      else if (m === month) {
        litres += e.qty;
        amount += e.qty * e.rate;
        byDay[e.date] = (byDay[e.date] || 0) + e.qty;
      }
    }
    for (const p of payments) {
      const m = monthOf(p.date);
      if (m < month) previous -= p.amount;
      else if (m === month) paid += p.amount;
    }
    const totals = Object.values(byDay);
    return {
      days: totals.filter((q) => q > 0).length,
      noMilk: totals.filter((q) => q === 0).length,
      litres: round2(litres), amount: round2(amount), previous: round2(previous),
      paid: round2(paid), due: round2(previous + amount - paid),
    };
  }

  /* ---------- farm ---------- */
  const ANIMALS = ['buffalo', 'cow', 'goat'];
  const USES = ['home', 'calves', 'waste'];
  const emptyDay = () => ({ am: {}, pm: {}, home: 0, calves: 0, waste: 0, sales: [] });

  // Everything produced must be accounted for.
  function farmDay(day) {
    const d = day || emptyDay();
    const sum = (list, f) => list.reduce((s, x) => s + f(x), 0);
    const am = sum(ANIMALS, (a) => d.am[a] || 0);
    const pm = sum(ANIMALS, (a) => d.pm[a] || 0);
    const sold = sum(d.sales, (x) => x.qty);
    const used = sum(USES, (u) => d[u] || 0);
    return {
      am: round2(am), pm: round2(pm), produced: round2(am + pm), sold: round2(sold), used: round2(used),
      left: round2(am + pm - sold - used), income: round2(sum(d.sales, (x) => x.qty * x.rate)),
    };
  }

  /* ---------- one person with a farm and a round ---------- */
  // Milk moving from own farm to own round is one event, written on both sides with the
  // same id. "own" keeps it out of the khata: nobody owes money to themselves.
  function sendOwn(S, { id, date, shift, qty, rate }) {
    (S.farm.days[date] ||= emptyDay()).sales.push({ id, name: '', qty, rate, own: true });
    S.loads.push({ id, date, shift, farm: '', qty, rate, own: true });
  }
  function removeOwn(S, id) {
    const keep = (x) => !(x.own && x.id === id);
    S.loads = S.loads.filter(keep);
    for (const d of Object.values(S.farm.days)) d.sales = d.sales.filter(keep);
  }
  // Farm and round as one business. Own milk cancels out, so it is never counted twice.
  function business(S, month) {
    const add = (list, f) => list.reduce((s, x) => s + f(x), 0);
    const here = (list) => list.filter((x) => monthOf(x.date) === month);
    const worth = (x) => x.qty * x.rate;
    const days = Object.entries(S.farm.days).filter(([k]) => monthOf(k) === month).map(([, d]) => d);
    const sales = days.flatMap((d) => d.sales), others = sales.filter((s) => !s.own);
    const loads = here(S.loads).filter((l) => !l.own);
    const given = Object.entries(S.entries).filter(([k]) => monthOf(k.split('|')[1]) === month).map(([, e]) => e);
    const r = {
      produced: add(days, (d) => farmDay(d).produced), used: add(days, (d) => farmDay(d).used),
      sent: add(sales.filter((s) => s.own), (s) => s.qty), soldRiders: add(others, (s) => s.qty),
      boughtLitres: add(loads, (l) => l.qty), delivered: add(given, (e) => e.qty),
      houses: add(given, worth), riders: add(others, worth), bought: add(loads, worth),
      farmCosts: add(here(S.farm.costs), (c) => c.amount), roundCosts: add(here(S.costs), (c) => c.amount),
    };
    r.profit = r.houses + r.riders - r.bought - r.farmCosts - r.roundCosts;
    for (const k of Object.keys(r)) r[k] = round2(r[k]);
    return r;
  }

  /* ---------- bill link: how a rider's record reaches a household without a server ---------- */
  function encodeBill(b) {
    const bytes = new TextEncoder().encode(JSON.stringify(b));
    let s = '';
    bytes.forEach((x) => { s += String.fromCharCode(x); });
    return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }
  // Anyone can craft a link, so rebuild the bill from checked values only.
  function cleanBill(b) {
    if (!b || !/^\d{4}-(0[1-9]|1[0-2])$/.test(b.month)) return null;
    const n = (v) => (Number.isFinite(v) ? round2(v) : 0);
    const days = {};
    for (const [k, v] of Object.entries(b.days || {})) {
      const d = Number(k);
      if (Number.isInteger(d) && d >= 1 && d <= daysInMonth(b.month) && Number.isFinite(v) && v >= 0) days[d] = round2(v);
    }
    return { from: text(b.from, 60), to: text(b.to, 60), month: b.month, days,
      amount: n(b.amount), previous: n(b.previous), paid: n(b.paid), due: n(b.due) };
  }
  function decodeBill(code) {
    try {
      const s = atob(String(code).replace(/-/g, '+').replace(/_/g, '/'));
      return cleanBill(JSON.parse(new TextDecoder().decode(Uint8Array.from(s, (c) => c.charCodeAt(0)))));
    } catch { return null; }
  }
  // What a home may see of its own account: this month and the two before. Nothing about anyone else.
  function houseBook(S, id, month) {
    const c = S.customers.find((x) => x.id === id);
    if (!c) return null;
    const entries = Object.entries(S.entries).filter(([k]) => k.startsWith(id + '|')).map(([k, e]) => ({ date: k.split('|')[1], ...e }));
    const payments = S.payments.filter((p) => p.cid === id);
    const months = [0, -1, -2].map((n) => addMonths(month, n)).map((m) => {
      const st = statement(entries, payments, m), days = {};
      for (const e of entries) if (monthOf(e.date) === m) { const d = Number(e.date.slice(8)); days[d] = round2((days[d] || 0) + e.qty); }
      return { from: S.name, to: c.name, month: m, days, amount: st.amount, previous: st.previous, paid: st.paid, due: st.due };
    }).filter((b) => Object.keys(b.days).length || b.due || b.paid);
    return { v: 1, months };
  }
  // mine: {date: {qty}}. Reports every day where the two records disagree.
  function compareBill(mine, bill) {
    return monthDates(bill.month).flatMap((date, i) => {
      const m = mine[date] ? round2(mine[date].qty) : null;
      const r = bill.days[i + 1] ?? null;
      // "No milk" and "nothing written" cost the same, so they are not a dispute.
      return (m || 0) === (r || 0) ? [] : [{ date, mine: m, rider: r }];
    });
  }

  // A home's days: its own marks, and the rider's for days the home left alone. Worked out each time and
  // never saved as the home's own, so it stays clear who wrote what. The bill gives one average rate.
  function homeDays(mine, bill) {
    if (!bill) return mine;
    const out = { ...mine }, litres = total(Object.values(bill.days), (q) => q);
    for (const [d, qty] of Object.entries(bill.days)) out[`${bill.month}-${pad(d)}`] ||= { qty, rate: litres ? bill.amount / litres : 0, rider: true };
    return out;
  }

  /* ---------- price per litre ---------- */
  // 0 means "not enough written yet", so the screens show nothing rather than a wrong figure.
  const perUnit = (worth, qty) => (qty ? round2(worth / qty) : 0);
  const total = (list, f) => list.reduce((s, x) => s + f(x), 0);
  // Rider who buys: what a litre cost, what it sold for, and the difference.
  function riderPrices(S, month) {
    const loads = S.loads.filter((l) => !l.own && monthOf(l.date) === month);
    const given = Object.entries(S.entries).filter(([k]) => monthOf(k.split('|')[1]) === month).map(([, e]) => e);
    const buy = perUnit(total(loads, (l) => l.qty * l.rate), total(loads, (l) => l.qty));
    const sell = perUnit(total(given, (e) => e.qty * e.rate), total(given, (e) => e.qty));
    return { buy, sell, margin: buy && sell ? round2(sell - buy) : 0 };
  }
  // Rider's month. Many riders start mid-month or skip writing what they load, and milk sold with no
  // purchase behind it would look like pure profit. So milk given beyond what was loaded that day is
  // "missing", valued at the usual farm rate. With no rate known, left is null: better no figure than a wrong one.
  function riderMonth(S, month) {
    const here = (list) => list.filter((x) => monthOf(x.date) === month), loads = here(S.loads), day = {};
    const given = Object.entries(S.entries).map(([k, e]) => ({ date: k.split('|')[1], ...e })).filter((e) => monthOf(e.date) === month);
    for (const e of given) day[e.date] = (day[e.date] || 0) + e.qty;
    for (const l of loads) if (day[l.date]) day[l.date] -= l.qty;
    const missing = round2(total(Object.values(day), (q) => Math.max(0, q)));
    const last = S.loads.filter((l) => monthOf(l.date) <= month).sort((a, b) => a.date.localeCompare(b.date)).pop();
    const rate = perUnit(total(loads, (l) => l.qty * l.rate), total(loads, (l) => l.qty)) || last?.rate || 0;
    const sales = total(given, (e) => e.qty * e.rate), bought = total(loads, (l) => l.qty * l.rate), costs = total(here(S.costs), (c) => c.amount);
    const guess = missing * rate;
    return { sales: round2(sales), bought: round2(bought), costs: round2(costs), missing, guess: round2(guess),
      left: missing && !rate ? null : round2(sales - bought - guess - costs) };
  }
  // Takes a house off the round with everything written for it.
  function removeHouse(S, id) {
    S.customers = S.customers.filter((c) => c.id !== id);
    S.payments = S.payments.filter((p) => p.cid !== id);
    for (const k of Object.keys(S.entries)) if (k.startsWith(id + '|')) delete S.entries[k];
  }
  // Own farm: costs spread over the milk produced, against what outsiders paid per litre.
  // Milk sent to the own round is not a sale; the houses it reaches are (when "round" is true).
  function farmPrices(S, month, round) {
    const days = Object.entries(S.farm.days).filter(([k]) => monthOf(k) === month).map(([, d]) => d);
    const sold = days.flatMap((d) => d.sales).filter((s) => !s.own);
    if (round) sold.push(...Object.entries(S.entries).filter(([k]) => monthOf(k.split('|')[1]) === month).map(([, e]) => e));
    const cost = perUnit(total(S.farm.costs.filter((c) => monthOf(c.date) === month), (c) => c.amount), total(days, (d) => farmDay(d).produced));
    const sell = perUnit(total(sold, (s) => s.qty * s.rate), total(sold, (s) => s.qty));
    return { cost, sell, margin: cost && sell ? round2(sell - cost) : 0 };
  }

  /* ---------- stored data ---------- */
  const text = (v, max = 80) => (typeof v === 'string' ? v.slice(0, max) : '');
  const MILKS = ['buffalo', 'cow', 'mix'];
  const SHIFTS = ['am', 'pm'];
  const isDate = (v) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);

  const blank = () => ({
    v: 2, role: null, lang: 'en', name: '', lastBackup: '',
    customers: [], entries: {}, payments: [], loads: [], farmPaid: [], costs: [],   // rider
    farm: { name: '', days: {}, paid: [], costs: [] },                                        // farm
    me: { supplier: '', qty: 1, rate: 220, freq: 'daily', startDate: dateKey(new Date()),
      entries: {}, payments: [], bills: {} },                                       // household
  });

  // Two open copies of the app share one register. "base" is what this copy last saw, "mine" is what
  // it holds now, "theirs" is what the other copy has written since. Only what I changed beats theirs.
  const same = (a, b) => {
    if (a === b) return true;
    if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false;
    const keys = Object.keys(a);
    return keys.length === Object.keys(b).length && keys.every((k) => k in b && same(a[k], b[k]));
  };
  const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
  const hasIds = (v) => Array.isArray(v) && v.every((x) => x && typeof x.id === 'string');
  function merge(base, mine, theirs) {
    if (same(theirs, base)) return mine;
    if (same(mine, base)) return theirs;
    // Houses, payments and so on are matched by id, so both copies' new rows survive.
    if (hasIds(base) && hasIds(mine) && hasIds(theirs)) {
      const map = (list) => Object.fromEntries(list.map((x) => [x.id, x]));
      const all = merge(map(base), map(mine), map(theirs));
      const ids = (list) => list.map((x) => x.id).filter((id) => base.some((b) => b.id === id));
      // My order wins only if I reordered the old rows.
      const moved = !same(ids(mine), base.map((x) => x.id).filter((id) => mine.some((m) => m.id === id)));
      const order = [...(moved ? mine : theirs), ...(moved ? theirs : mine)].map((x) => x.id);
      return [...new Set(order)].filter((id) => Object.hasOwn(all, id)).map((id) => all[id]);
    }
    if (isObj(base) && isObj(mine) && isObj(theirs)) {
      const out = {};
      for (const k of new Set([...Object.keys(theirs), ...Object.keys(mine)])) {
        const has = (o) => Object.hasOwn(o, k);
        // A key missing on one side that base had was deleted there; keep it deleted unless the other side edited it.
        if (has(mine) && has(theirs)) out[k] = merge(has(base) ? base[k] : isObj(mine[k]) ? {} : Array.isArray(mine[k]) ? [] : undefined, mine[k], theirs[k]);
        else if (!has(base)) out[k] = has(mine) ? mine[k] : theirs[k];
        else if (!same(base[k], has(mine) ? mine[k] : theirs[k])) out[k] = has(mine) ? mine[k] : theirs[k];
      }
      return out;
    }
    return mine;                                     // both changed the same value: the latest save wins
  }

  // A backup is due a week after the last one, or a week after the first record if there is none.
  const writtenDates = (S) => [
    ...Object.keys(S.entries).map((k) => k.split('|')[1]), ...Object.keys(S.farm.days), ...Object.keys(S.me.entries),
    ...[S.loads, S.payments, S.costs, S.farmPaid, S.farm.paid, S.farm.costs, S.me.payments].flat().map((x) => x.date),
  ].sort();
  // False for a register nobody has written in yet. It is never backed up, so it can never become the newest copy.
  const hasRecords = (S) => S.customers.length > 0 || writtenDates(S).length > 0;
  // "online" is the day of the last copy kept online, if any.
  function backupDue(S, today, online = '') {
    const dates = writtenDates(S);
    if (!dates.length) return null;
    const last = S.lastBackup > online ? S.lastBackup : online, since = last || dates[0];
    const days = Math.round((parseKey(today) - parseKey(since)) / 86400000);
    return days >= (online ? 3 : 7) ? { days, never: !last } : null;
  }
  // What an automatic backup holds: who the account belongs to, which homes' links were sent, and the register.
  // Role and language are left out: they are only where the person was looking.
  const packBackup = (person, links, S) => ({ v: 1, name: person.name, phone: person.phone, roles: person.roles, links, register: { ...S, role: null, lang: 'en' } });
  function openBackup(raw) {
    const register = normalise(raw?.register);
    if (!register) return null;
    const roles = ['delivery', 'farm', 'me'].filter((r) => Array.isArray(raw.roles) && raw.roles.includes(r));
    const links = Object.fromEntries(Object.entries(isObj(raw.links) ? raw.links : {}).filter(([k, v]) => /^[a-z0-9]{1,40}$/i.test(k) && typeof v === 'string').map(([k, v]) => [k, v.slice(0, 60)]));
    return { name: text(raw.name, 60), roles, links, register };
  }

  // Rebuilds state from any v1 or v2 data, keeping only known fields of the right type.
  // One function covers both upgrading phones and restoring files someone may have edited.
  function normalise(raw) {
    if (!raw || (raw.v !== 1 && raw.v !== 2)) return null;
    const out = blank();
    const num = (v, d = 0) => (Number.isFinite(v) && v >= 0 ? v : d);
    const id = (v) => (typeof v === 'string' && /^[a-z0-9]{1,40}$/i.test(v) ? v : null);
    const pick = (v, list) => (list.includes(v) ? v : list[0]);
    const arr = (v) => (Array.isArray(v) ? v : []);
    const obj = (v) => (v && typeof v === 'object' ? v : {});
    const rows = (list, extra) => arr(list).filter((x) => x && id(x.id) && isDate(x.date))
      .map((x) => ({ id: x.id, date: x.date, ...extra(x) }));
    const entry = (e) => ({ qty: num(e?.qty), rate: num(e?.rate) });
    const own = (x) => (x.own === true ? { own: true } : {});
    const paid = (x) => ({ amount: num(x.amount) });

    out.role = [null, 'delivery', 'farm', 'me', 'both'].includes(raw.role) ? raw.role : null;
    out.lang = pick(raw.lang, ['en', 'ur']);
    out.name = text(raw.name, 60);
    out.lastBackup = isDate(raw.lastBackup) ? raw.lastBackup : '';

    out.customers = arr(raw.customers).filter((c) => c && id(c.id)).map((c) => ({
      id: c.id, name: text(c.name, 60), phone: text(c.phone, 20), area: text(c.area),
      // v1 had one quantity and no milk type or shift.
      plan: (raw.v === 1 ? [{ milk: 'mix', shift: 'am', qty: c.qty, rate: c.rate }] : arr(c.plan)).slice(0, 6)
        .map((p) => ({ milk: pick(p.milk, MILKS), shift: pick(p.shift, SHIFTS), ...entry(p), ...(isDate(p.since) ? { since: p.since } : {}) })),
      freq: pick(c.freq, ['daily', 'alternate']),
      startDate: isDate(c.startDate) ? c.startDate : dateKey(new Date()),
      active: c.active !== false,
      awayFrom: isDate(c.awayFrom) ? c.awayFrom : '', awayTo: isDate(c.awayTo) ? c.awayTo : '',
      ...(text(c.dropNote).trim() ? { dropNote: text(c.dropNote).trim() } : {}),
    }));
    for (const [k, e] of Object.entries(obj(raw.entries))) {
      const [cid, date, shift = 'am', milk = 'mix'] = k.split('|');
      if (id(cid) && isDate(date) && SHIFTS.includes(shift) && MILKS.includes(milk)) {
        out.entries[[cid, date, shift, milk].join('|')] = entry(e);
      }
    }
    out.payments = rows(raw.payments, (x) => ({ cid: id(x.cid) || '', ...paid(x) }));
    out.loads = rows(raw.loads, (x) => ({ shift: pick(x.shift, SHIFTS), farm: text(x.farm, 60), ...entry(x), ...own(x) }));
    out.farmPaid = rows(raw.farmPaid, (x) => ({ name: text(x.name, 60), ...paid(x) }));
    const cost = (x) => ({ cat: text(x.cat, 20), ...paid(x) });
    out.costs = rows(raw.costs, cost);

    const farm = obj(raw.farm);
    out.farm.name = text(farm.name, 60);
    for (const [k, d] of Object.entries(obj(raw.v === 1 ? farm : farm.days))) {
      if (!isDate(k) || !d) continue;
      const milking = (m) => Object.fromEntries(ANIMALS.map((a) => [a, num(obj(m)[a])]));
      out.farm.days[k] = {
        am: milking(raw.v === 1 ? d : d.am), pm: milking(d.pm),
        home: num(d.home), calves: num(d.calves), waste: num(d.waste),
        sales: arr(d.sales).filter((s) => s && id(s.id)).map((s) => ({ id: s.id, name: text(s.name, 60), ...entry(s), ...own(s) })),
      };
    }
    out.farm.paid = rows(farm.paid, (x) => ({ name: text(x.name, 60), ...paid(x) }));
    out.farm.costs = rows(farm.costs, cost);

    const me = obj(raw.me);
    Object.assign(out.me, { supplier: text(me.supplier, 60), qty: num(me.qty, 1), rate: num(me.rate, 220),
      freq: pick(me.freq, ['daily', 'alternate']), startDate: isDate(me.startDate) ? me.startDate : out.me.startDate });
    for (const [k, e] of Object.entries(obj(me.entries))) if (isDate(k)) out.me.entries[k] = entry(e);
    out.me.payments = rows(me.payments, paid);
    for (const b of Object.values(obj(me.bills))) { const c = cleanBill(b); if (c) out.me.bills[c.month] = c; }
    return out;
  }

  /* ---------- sharing ---------- */
  // 03001234567 -> 923001234567 (format wa.me expects)
  function waNumber(phone) {
    let p = String(phone || '').replace(/\D/g, '');
    if (p.startsWith('00')) p = p.slice(2);
    else if (p.startsWith('0')) p = '92' + p.slice(1);
    return p;
  }
  // Pakistani mobiles must be complete; other countries only need a sensible length.
  const validPhone = (phone) => { const p = waNumber(phone); return p.startsWith('92') ? /^923\d{9}$/.test(p) : /^\d{10,15}$/.test(p); };
  // Quote every cell, and defuse text that Excel would run as a formula.
  function csvCell(v) {
    let s = String(v ?? '');
    if (typeof v === 'string' && /^[=+\-@]/.test(s)) s = "'" + s;
    return `"${s.replace(/"/g, '""')}"`;
  }

  const api = { dateKey, monthOf, parseKey, daysInMonth, monthDates, addMonths, addDays, round2,
    isAway, dropAt, isDue, unmarkedDays, writtenIn, planOn, roundDay, statement, ANIMALS, USES, MILKS, SHIFTS, emptyDay, farmDay,
    encodeBill, decodeBill, cleanBill, houseBook, riderPrices, farmPrices, compareBill, homeDays, riderMonth, removeHouse, blank, normalise, merge, backupDue, hasRecords, packBackup, openBackup, sendOwn, removeOwn, business, waNumber, validPhone, csvCell };
  if (typeof module !== 'undefined') module.exports = api;
  else root.Core = api;
})(this);
