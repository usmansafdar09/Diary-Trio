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

  // Is this customer expected on this date? Used only to highlight, never to
  // record: a register must contain only what a person actually marked.
  function isDue(customer, key) {
    if (customer.freq !== 'alternate') return true;
    const days = Math.round((parseKey(key) - parseKey(customer.startDate)) / 86400000);
    return Math.abs(days) % 2 === 0;
  }

  const round2 = (n) => Math.round((n + Number.EPSILON) * 100) / 100;

  // entries: [{date, qty, rate}]  payments: [{date, amount}]
  // Each entry carries its own rate, so a price rise never rewrites old bills.
  function statement(entries, payments, month) {
    let previous = 0, litres = 0, amount = 0, paid = 0, days = 0, noMilk = 0;
    for (const e of entries) {
      const m = monthOf(e.date);
      if (m < month) previous += e.qty * e.rate;
      else if (m === month) {
        litres += e.qty;
        amount += e.qty * e.rate;
        if (e.qty > 0) days++; else noMilk++;
      }
    }
    for (const p of payments) {
      const m = monthOf(p.date);
      if (m < month) previous -= p.amount;
      else if (m === month) paid += p.amount;
    }
    return {
      days, noMilk,
      litres: round2(litres),
      amount: round2(amount),
      previous: round2(previous),
      paid: round2(paid),
      due: round2(previous + amount - paid),
    };
  }

  // Farm day: everything produced must be accounted for.
  function farmDay(day) {
    const d = day || {};
    const produced = (d.buffalo || 0) + (d.cow || 0) + (d.goat || 0);
    const sold = (d.sales || []).reduce((s, x) => s + x.qty, 0);
    const income = (d.sales || []).reduce((s, x) => s + x.qty * x.rate, 0);
    const used = (d.home || 0) + (d.calves || 0) + (d.waste || 0);
    return {
      produced: round2(produced),
      sold: round2(sold),
      used: round2(used),
      left: round2(produced - sold - used),
      income: round2(income),
    };
  }

  // 03001234567 -> 923001234567 (format wa.me expects)
  function waNumber(phone) {
    let p = String(phone || '').replace(/\D/g, '');
    if (p.startsWith('00')) p = p.slice(2);
    else if (p.startsWith('0')) p = '92' + p.slice(1);
    return p;
  }

  // Quote every cell, and defuse text that Excel would run as a formula.
  function csvCell(v) {
    let s = String(v ?? '');
    if (typeof v === 'string' && /^[=+\-@]/.test(s)) s = "'" + s;
    return `"${s.replace(/"/g, '""')}"`;
  }

  const api = { dateKey, monthOf, parseKey, daysInMonth, monthDates, addMonths, addDays,
    isDue, statement, farmDay, round2, waNumber, csvCell };
  if (typeof module !== 'undefined') module.exports = api;
  else root.Core = api;
})(this);
