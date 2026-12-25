// Sample register for showing the app to people. Lives in memory only.
function demoState(C, lang) {
  const S = C.blank();
  const today = C.dateKey(new Date());
  const start = C.addMonths(C.monthOf(today), -1) + '-01';
  // Fixed pattern, not Math.random, so every demo tells the same story.
  const skip = (i, n) => (i * 7 + n * 5) % 19 === 0;
  S.lang = lang; S.name = 'Akram Doodh Wala'; S.farm.name = 'Akram Dairy Farm';
  const house = (id, name, area, plan, extra = {}) => ({ id, name, area, phone: '', freq: 'daily', startDate: start,
    active: true, awayFrom: '', awayTo: '', plan: plan.map(([milk, shift, qty, rate]) => ({ milk, shift, qty, rate })), ...extra });
  S.customers = [
    house('h1', 'Ahmed Raza', 'House 12, Street 4', [['buffalo', 'am', 2, 240]]),
    house('h2', 'Mrs Farooq', 'House 15, Street 4', [['cow', 'am', 1.5, 220], ['buffalo', 'pm', 1, 240]]),
    house('h3', 'Bilal Khan', 'House 3, Street 7', [['buffalo', 'am', 1, 240]], { freq: 'alternate' }),
    house('h4', 'Dr Saima', 'House 21, Street 7', [['cow', 'am', 3, 220]]),
    house('h5', 'Tariq Mehmood', 'Flat 6, Block B', [['buffalo', 'am', 1, 240]], { awayFrom: C.addDays(today, -2), awayTo: C.addDays(today, 4) }),
    house('h6', 'Hina Aslam', 'Flat 9, Block B', [['buffalo', 'am', 0.5, 240], ['cow', 'am', 1, 220]]),
    house('h7', 'Imran Sheikh', 'House 40, Street 9', [['buffalo', 'pm', 2, 240]]),
  ];
  let i = 0;
  for (let k = start; k <= today; k = C.addDays(k, 1), i++) {
    S.customers.forEach((c, n) => c.plan.forEach((p) => {
      if (!C.isDue(c, k)) return;
      if (k === today && (n > 1 || p.shift === 'pm')) return;       // today's round is half done
      S.entries[[c.id, k, p.shift, p.milk].join('|')] = { qty: skip(i, n) ? 0 : p.qty, rate: p.rate };
    }));
    S.loads.push({ id: 'l' + i, date: k, shift: 'am', farm: 'Chaudhry Farm', qty: 4, rate: 180 });
    if (k < today) S.loads.push({ id: 'm' + i, date: k, shift: 'pm', farm: 'Chaudhry Farm', qty: 4, rate: 180 });
    if (i % 4 === 0) S.costs.push({ id: 'c' + i, date: k, cat: 'petrol', amount: 700 });

    const wave = Math.round(Math.sin(i / 3) * 6);
    S.farm.days[k] = { am: { buffalo: 74 + wave, cow: 32, goat: 3 },
      pm: k === today ? { buffalo: 0, cow: 0, goat: 0 } : { buffalo: 58 + wave, cow: 26, goat: 2 }, home: 3, calves: 6, waste: 0,
      sales: [{ id: 's' + i, name: 'Sajid', qty: 60, rate: 180 }, ...(k === today ? [] : [{ id: 't' + i, name: 'Nadeem', qty: 110, rate: 178 }])] };
    // The sample person has a farm and a round, so the link between them can be seen.
    C.sendOwn(S, { id: 'o' + i, date: k, shift: 'am', qty: 8, rate: 180 });
    if (i % 5 === 0) S.farm.costs.push({ id: 'f' + i, date: k, cat: 'fodder', amount: 38000 }, { id: 'g' + i, date: k, cat: 'feed', amount: 24000 });
    // The household forgot two days and marked one differently: something to compare.
    if (k >= C.monthOf(today) + '-01' && k < today && ![4, 11].includes(Number(k.slice(8)))) {
      S.me.entries[k] = { qty: Number(k.slice(8)) === 9 ? 1 : 2, rate: 240 };
    }
  }
  const last = C.addMonths(C.monthOf(today), 0) + '-01';
  ['h1', 'h2', 'h4', 'h6'].forEach((cid, n) => {
    const st = C.statement(Object.entries(S.entries).filter(([k]) => k.startsWith(cid + '|')).map(([k, e]) => ({ date: k.split('|')[1], ...e })), [], C.monthOf(start));
    S.payments.push({ id: 'p' + n, cid, date: last, amount: n === 2 ? 10000 : st.amount });
  });
  const lastMonth = (f) => C.monthDates(C.monthOf(start)).reduce((s, k) => s + f(k), 0);
  S.farmPaid.push({ id: 'q1', name: 'Chaudhry Farm', date: last, amount: lastMonth(() => 8 * 180) });
  S.farm.paid.push({ id: 'r1', name: 'Sajid', date: last, amount: lastMonth(() => 60 * 180) },
    { id: 'r2', name: 'Nadeem', date: last, amount: lastMonth(() => 110 * 178) - 45000 });
  S.farm.costs.push({ id: 'z1', date: last, cat: 'labour', amount: 70000 });
  const days = {};
  C.monthDates(C.monthOf(today)).forEach((k, n) => { if (k < today) days[n + 1] = 2; });
  const amount = Object.keys(days).length * 480;
  Object.assign(S.me, { supplier: 'Akram', qty: 2, rate: 240, startDate: C.monthOf(today) + '-01' });
  if (amount) S.me.bills[C.monthOf(today)] = { from: S.name, to: 'Ahmed Raza', month: C.monthOf(today), days, amount, previous: 0, paid: 0, due: amount };
  return S;
}
