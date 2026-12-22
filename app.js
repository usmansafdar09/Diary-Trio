// UI layer. All state lives in one object saved to localStorage: no server, so the
// app works with no signal. Records carry ids so they can be synced later.
(function () {
  'use strict';
  const C = Core;
  const KEY = 'dairytrio.v1';
  const today = () => C.dateKey(new Date());
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

  const blank = () => ({
    v: 1, role: null, lang: 'en',
    customers: [], entries: {}, payments: [],          // delivery rider
    farm: {},                                          // date -> farm day
    me: { supplier: '', qty: 1, rate: 220, entries: {}, payments: [] }, // customer
  });

  function load() {
    try { return Object.assign(blank(), JSON.parse(localStorage.getItem(KEY)) || {}); }
    catch { return blank(); }
  }
  let S = load();
  const view = { tab: null, date: today(), month: C.monthOf(today()) };

  const t = (k) => (STRINGS[k] || [k, k])[S.lang === 'ur' ? 1 : 0];
  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(S)); }
    catch { alert(t('saveFailed')); }
  }

  // Everything typed by a user is escaped before it goes into HTML.
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const money = (n) => `${t('rs')} ${C.round2(n).toLocaleString('en-PK')}`;
  const locale = () => (S.lang === 'ur' ? 'ur-PK' : 'en-GB');
  const niceDate = (k) => C.parseKey(k).toLocaleDateString(locale(), { weekday: 'short', day: 'numeric', month: 'short' });
  const niceMonth = (m) => C.parseKey(m + '-01').toLocaleDateString(locale(), { month: 'long', year: 'numeric' });
  const $ = (sel, el = document) => el.querySelector(sel);

  /* ---------- data helpers ---------- */
  const entryKey = (cid, date) => `${cid}|${date}`;
  const entriesOf = (cid) => Object.entries(S.entries)
    .filter(([k]) => k.startsWith(cid + '|'))
    .map(([k, e]) => ({ date: k.split('|')[1], ...e }));
  const paymentsOf = (cid) => S.payments.filter((p) => p.cid === cid);
  const myEntries = () => Object.entries(S.me.entries).map(([date, e]) => ({ date, ...e }));
  const activeCustomers = () => S.customers.filter((c) => c.active);

  /* ---------- bottom sheet ---------- */
  const sheet = $('#sheet');
  function openSheet(html, wire) {
    sheet.innerHTML = `${html}<button class="btn ghost" data-close>${t('cancel')}</button>`;
    sheet.querySelector('[data-close]').onclick = () => sheet.close();
    if (wire) wire(sheet);
    if (!sheet.open) sheet.showModal();
  }
  const field = (label, name, value, type = 'text', extra = '') =>
    `<label>${label}<input name="${name}" type="${type}" value="${esc(value)}" ${extra}></label>`;
  const decimal = 'inputmode="decimal" step="any" min="0"';
  const positive = (v) => { const n = Number(v); if (n > 0) return n; alert(t('badNumber')); return null; };

  // One editor for a day's milk, shared by the rider register and the customer log.
  function editEntry({ title, date, current, qty, rate, set }) {
    const q = current && current.qty > 0 ? current.qty : qty;
    const r = current ? current.rate : rate;
    openSheet(`<h2>${esc(title)}</h2><p class="muted">${niceDate(date)}</p>
      <div class="chips">${[0.5, 1, 1.5, 2, 3, 5].map((n) => `<button data-q="${n}">${n}</button>`).join('')}</div>
      <form>${field(t('litres'), 'qty', q, 'number', decimal)}
        ${field(t('rate'), 'rate', r, 'number', decimal)}
        <button class="btn">${t('save')}</button></form>
      <div class="row"><button class="btn warn" data-none>${t('noMilk')}</button>
      ${current ? `<button class="btn ghost" data-clear>${t('clear')}</button>` : ''}</div>`, (el) => {
      const form = $('form', el);
      const done = (value) => { set(value); save(); sheet.close(); render(); };
      el.querySelectorAll('[data-q]').forEach((b) => { b.onclick = () => { form.qty.value = b.dataset.q; }; });
      form.onsubmit = (ev) => {
        ev.preventDefault();
        const nq = positive(form.qty.value); const nr = nq && positive(form.rate.value);
        if (nr) done({ qty: nq, rate: nr });
      };
      $('[data-none]', el).onclick = () => done({ qty: 0, rate: r });
      if (current) $('[data-clear]', el).onclick = () => done(null);
    });
  }

  function editDelivery(c, date) {
    const k = entryKey(c.id, date);
    editEntry({ title: c.name, date, current: S.entries[k], qty: c.qty, rate: c.rate,
      set: (v) => { if (v) S.entries[k] = v; else delete S.entries[k]; } });
  }

  function editCustomer(c) {
    const x = c || { name: '', phone: '', area: '', qty: 1, rate: 220, freq: 'daily', startDate: today(), active: true };
    const opt = (v) => `<option value="${v}" ${x.freq === v ? 'selected' : ''}>${t(v)}</option>`;
    openSheet(`<h2>${t(c ? 'editCustomer' : 'addCustomer')}</h2><form>
      ${field(t('name'), 'name', x.name, 'text', 'required maxlength="60"')}
      ${field(t('area'), 'area', x.area, 'text', 'maxlength="80"')}
      ${field(t('phone'), 'phone', x.phone, 'tel')}
      ${field(t('usualQty'), 'qty', x.qty, 'number', decimal)}
      ${field(t('rate'), 'rate', x.rate, 'number', decimal)}
      <label>${t('freq')}<select name="freq">${opt('daily')}${opt('alternate')}</select></label>
      ${field(t('startDate'), 'startDate', x.startDate, 'date', 'required')}
      <label class="check"><input type="checkbox" name="active" ${x.active ? 'checked' : ''}> ${t('active')}</label>
      <button class="btn">${t('save')}</button></form>`, (el) => {
      $('form', el).onsubmit = (ev) => {
        ev.preventDefault();
        const f = ev.target;
        const qty = positive(f.qty.value); const rate = qty && positive(f.rate.value);
        if (!rate || !f.elements.name.value.trim()) return;
        const rec = { id: x.id || uid(), name: f.elements.name.value.trim(), area: f.area.value.trim(),
          phone: f.phone.value.trim(), qty, rate, freq: f.freq.value, startDate: f.startDate.value,
          active: f.active.checked };
        if (c) Object.assign(c, rec); else S.customers.push(rec);
        save(); sheet.close(); render();
      };
    });
  }

  /* ---------- bill (used by rider and by customer) ---------- */
  function billHtml(st, month) {
    const row = (l, v, cls = '') => `<tr class="${cls}"><td>${l}</td><td>${v}</td></tr>`;
    return `<table class="bill">
      ${row(t('daysInMonth'), C.daysInMonth(month))}${row(t('days'), st.days)}${row(t('daysNoMilk'), st.noMilk)}
      ${row(t('litres'), st.litres)}${row(t('monthAmount'), money(st.amount))}
      ${row(t('previous'), money(st.previous))}${row(t('paid'), money(st.paid))}
      ${row(t('due'), money(st.due), 'strong')}</table>`;
  }

  function paymentsHtml(list) {
    const rows = list.filter((p) => C.monthOf(p.date) === view.month)
      .sort((a, b) => a.date.localeCompare(b.date))
      .map((p) => `<li><span>${niceDate(p.date)}</span><b>${money(p.amount)}</b>
        <button class="link" data-delpay="${p.id}">${t('delete')}</button></li>`).join('');
    return `${rows ? `<h3>${t('payments')}</h3><ul class="list">${rows}</ul>` : ''}
      <form class="pay">${field(t('amount'), 'amount', '', 'number', decimal + ' required')}
      ${field(t('date'), 'date', today(), 'date', `required max="${today()}"`)}
      <button class="btn">${t('addPayment')}</button></form>`;
  }

  function wirePayments(el, list, cid, refresh) {
    $('form.pay', el).onsubmit = (ev) => {
      ev.preventDefault();
      const amount = positive(ev.target.amount.value);
      if (!amount) return;
      list.push({ id: uid(), cid, date: ev.target.date.value, amount });
      save(); refresh();
    };
    el.querySelectorAll('[data-delpay]').forEach((b) => {
      b.onclick = () => {
        if (!confirm(t('confirmDelete'))) return;
        list.splice(list.findIndex((p) => p.id === b.dataset.delpay), 1);
        save(); refresh();
      };
    });
  }

  function billText(c, st) {
    const lines = entriesOf(c.id).filter((e) => C.monthOf(e.date) === view.month)
      .sort((a, b) => a.date.localeCompare(b.date))
      .map((e) => `${Number(e.date.slice(8))}: ${e.qty ? e.qty + ' L' : t('noMilk')}`);
    return [`Dairy Trio - ${c.name}`, niceMonth(view.month), ...lines, '',
      `${t('litres')}: ${st.litres}`, `${t('monthAmount')}: ${money(st.amount)}`,
      `${t('previous')}: ${money(st.previous)}`, `${t('paid')}: ${money(st.paid)}`,
      `${t('due')}: ${money(st.due)}`].join('\n');
  }

  function customerBill(c) {
    const st = C.statement(entriesOf(c.id), paymentsOf(c.id), view.month);
    openSheet(`<h2>${esc(c.name)}</h2><p class="muted">${niceMonth(view.month)}</p>${billHtml(st, view.month)}
      <a class="btn wa" target="_blank" rel="noopener"
        href="https://wa.me/${C.waNumber(c.phone)}?text=${encodeURIComponent(billText(c, st))}">${t('share')}</a>
      ${paymentsHtml(paymentsOf(c.id))}`, (el) => {
      wirePayments(el, S.payments, c.id, () => { customerBill(c); render(); });
    });
  }

  /* ---------- navigation bits ---------- */
  const stepper = (label, id) => `<div class="stepper"><button data-${id}="-1" aria-label="previous">‹</button>
    <strong>${label}</strong><button data-${id}="1" aria-label="next">›</button></div>`;
  function wireSteppers(el) {
    el.querySelectorAll('[data-date]').forEach((b) => { b.onclick = () => {
      const next = C.addDays(view.date, +b.dataset.date);
      if (next <= today()) { view.date = next; render(); }   // no future entries
    }; });
    el.querySelectorAll('[data-month]').forEach((b) => { b.onclick = () => {
      view.month = C.addMonths(view.month, +b.dataset.month); render();
    }; });
  }
  const stat = (label, value, cls = '') => `<div class="stat ${cls}"><small>${label}</small><b>${value}</b></div>`;

  /* ---------- rider screens ---------- */
  function screenToday(el) {
    const list = activeCustomers();
    if (!list.length) { view.tab = 'customers'; return render(); }
    const d = view.date;
    const order = [...list].sort((a, b) => C.isDue(b, d) - C.isDue(a, d));
    const total = list.reduce((s, c) => s + (S.entries[entryKey(c.id, d)]?.qty || 0), 0);
    el.innerHTML = `${stepper(niceDate(d), 'date')}
      <div class="stats">${stat(t('given'), C.round2(total) + ' L')}</div>
      <ul class="list cards">${order.map((c) => {
        const e = S.entries[entryKey(c.id, d)];
        const due = C.isDue(c, d);
        return `<li class="${due || e ? '' : 'faded'}">
          <button class="who" data-edit="${c.id}"><b>${esc(c.name)}</b>
            <small>${esc(c.area)}${due ? '' : ' · ' + t('notDue')}</small></button>
          ${e ? `<button class="mark ${e.qty ? 'yes' : 'no'}" data-edit="${c.id}">${e.qty ? e.qty + ' L' : t('noMilk')}</button>`
              : `<button class="mark" data-quick="${c.id}">+ ${c.qty} L</button>`}</li>`;
      }).join('')}</ul>`;
    wireSteppers(el);
    const find = (id) => S.customers.find((c) => c.id === id);
    el.querySelectorAll('[data-quick]').forEach((b) => { b.onclick = () => {
      const c = find(b.dataset.quick);
      S.entries[entryKey(c.id, d)] = { qty: c.qty, rate: c.rate };
      save(); render();
    }; });
    el.querySelectorAll('[data-edit]').forEach((b) => { b.onclick = () => editDelivery(find(b.dataset.edit), d); });
  }

  // Excel/paper style: one row per house, one column per day of the month.
  function screenRegister(el) {
    const dates = C.monthDates(view.month);
    const now = today();
    // Stopped customers stay visible in months where they have records.
    const rows = S.customers.filter((c) => c.active || entriesOf(c.id).some((e) => C.monthOf(e.date) === view.month));
    el.innerHTML = `${stepper(niceMonth(view.month), 'month')}
      <div class="grid"><table><thead><tr><th>${t('name')}</th>
        ${dates.map((k) => `<th class="${k === now ? 'now' : ''}">${Number(k.slice(8))}</th>`).join('')}
        <th>${t('litres')}</th><th>${t('rs')}</th></tr></thead><tbody>
      ${rows.map((c) => {
        const st = C.statement(entriesOf(c.id), [], view.month);
        return `<tr><th><button class="link" data-bill="${c.id}">${esc(c.name)}</button></th>
          ${dates.map((k) => {
            const e = S.entries[entryKey(c.id, k)];
            return `<td class="${k === now ? 'now' : ''} ${e && !e.qty ? 'no' : ''}" ${k <= now ? `data-cell="${c.id}|${k}"` : ''}>${e ? e.qty || '✕' : ''}</td>`;
          }).join('')}<td class="sum">${st.litres}</td><td class="sum">${st.amount.toLocaleString('en-PK')}</td></tr>`;
      }).join('')}</tbody></table></div>
      <button class="btn ghost" data-csv>${t('exportCsv')}</button>`;
    wireSteppers(el);
    const find = (id) => S.customers.find((c) => c.id === id);
    el.querySelectorAll('[data-cell]').forEach((td) => { td.onclick = () => {
      const [cid, date] = td.dataset.cell.split('|');
      editDelivery(find(cid), date);
    }; });
    el.querySelectorAll('[data-bill]').forEach((b) => { b.onclick = () => customerBill(find(b.dataset.bill)); });
    $('[data-csv]', el).onclick = () => {
      const head = ['Name', ...dates.map((k) => Number(k.slice(8))), 'Litres', 'Amount'];
      const body = rows.map((c) => {
        const st = C.statement(entriesOf(c.id), [], view.month);
        return [c.name, ...dates.map((k) => S.entries[entryKey(c.id, k)]?.qty ?? ''), st.litres, st.amount];
      });
      // The leading BOM makes Excel read Urdu names correctly.
      download(`dairy-register-${view.month}.csv`, '\ufeff' + [head, ...body].map((r) => r.map(C.csvCell).join(',')).join('\r\n'), 'text/csv');
    };
  }

  function screenCustomers(el) {
    el.innerHTML = `<button class="btn" data-add>+ ${t('addCustomer')}</button>
      ${S.customers.length ? '' : `<p class="muted center">${t('noCustomers')}</p>`}
      <ul class="list cards">${S.customers.map((c) => `<li class="${c.active ? '' : 'faded'}">
        <button class="who" data-id="${c.id}"><b>${esc(c.name)}</b>
        <small>${esc(c.area)} · ${c.qty} L · ${t(c.freq)} · ${money(c.rate)}</small></button></li>`).join('')}</ul>`;
    $('[data-add]', el).onclick = () => editCustomer();
    el.querySelectorAll('[data-id]').forEach((b) => { b.onclick = () => editCustomer(S.customers.find((c) => c.id === b.dataset.id)); });
  }

  /* ---------- farm screens ---------- */
  const emptyDay = () => ({ buffalo: 0, cow: 0, goat: 0, home: 0, calves: 0, waste: 0, sales: [] });

  function screenFarmDay(el) {
    const day = S.farm[view.date] || emptyDay();
    const sum = C.farmDay(day);
    const inputs = (keys) => keys.map((k) => field(t(k), k, day[k] || '', 'number', decimal)).join('');
    const commit = () => { S.farm[view.date] = day; save(); render(); };
    el.innerHTML = `${stepper(niceDate(view.date), 'date')}
      <div class="stats">${stat(t('produced'), sum.produced)}${stat(t('sold'), sum.sold)}
        ${stat(t('left'), sum.left, sum.left < 0 ? 'bad' : '')}</div>
      ${sum.left < 0 ? `<p class="alert">${t('overOut')}</p>` : ''}
      <h3>${t('produced')} (${t('litres')})</h3><div class="cols">${inputs(['buffalo', 'cow', 'goat'])}</div>
      <h3>${t('soldTo')}</h3>
      <ul class="list">${day.sales.map((s, i) => `<li><span>${esc(s.name)}</span><b>${s.qty} L · ${money(s.qty * s.rate)}</b>
        <button class="link" data-del="${i}">${t('delete')}</button></li>`).join('')}</ul>
      <button class="btn ghost" data-sale>+ ${t('addSale')}</button>
      <h3>${t('notSold')} (${t('litres')})</h3><div class="cols">${inputs(['home', 'calves', 'waste'])}</div>`;
    wireSteppers(el);
    el.querySelectorAll('.cols input').forEach((i) => { i.onchange = () => {
      day[i.name] = Math.max(0, Number(i.value) || 0);
      S.farm[view.date] = day; save();
      // Redraw after the tap that moved focus has landed, so it is not lost.
      setTimeout(() => {
        const next = document.activeElement?.name;
        render();
        if (next) $(`#main input[name="${next}"]`)?.focus();
      }, 150);
    }; });
    el.querySelectorAll('[data-del]').forEach((b) => { b.onclick = () => {
      if (confirm(t('confirmDelete'))) { day.sales.splice(+b.dataset.del, 1); commit(); }
    }; });
    $('[data-sale]', el).onclick = () => {
      const all = Object.keys(S.farm).sort().flatMap((k) => S.farm[k].sales);
      const last = all[all.length - 1];
      const names = [...new Set(all.map((s) => s.name))];
      openSheet(`<h2>${t('addSale')}</h2><form>
        ${field(t('buyer'), 'buyer', '', 'text', 'required list="buyers" maxlength="60"')}
        <datalist id="buyers">${names.map((n) => `<option value="${esc(n)}">`).join('')}</datalist>
        ${field(t('litres'), 'qty', '', 'number', decimal + ' required')}
        ${field(t('rate'), 'rate', last?.rate || 180, 'number', decimal + ' required')}
        <button class="btn">${t('save')}</button></form>`, (s) => {
        $('form', s).onsubmit = (ev) => {
          ev.preventDefault();
          const f = ev.target;
          const qty = positive(f.qty.value); const rate = qty && positive(f.rate.value);
          if (!rate || !f.buyer.value.trim()) return;
          day.sales.push({ id: uid(), name: f.buyer.value.trim(), qty, rate });
          sheet.close(); commit();
        };
      });
    };
  }

  function screenFarmMonth(el) {
    const rows = C.monthDates(view.month).filter((k) => S.farm[k]).map((k) => ({ k, ...C.farmDay(S.farm[k]) }));
    const tot = (f) => C.round2(rows.reduce((s, r) => s + r[f], 0));
    const cells = (r) => ['produced', 'sold', 'used', 'left'].map((f) => `<td>${r[f]}</td>`).join('');
    el.innerHTML = `${stepper(niceMonth(view.month), 'month')}
      <div class="stats">${stat(t('produced'), tot('produced') + ' L')}${stat(t('income'), money(tot('income')))}</div>
      <div class="grid"><table><thead><tr><th>${t('date')}</th><th>${t('produced')}</th><th>${t('sold')}</th>
        <th>${t('home')}+</th><th>${t('left')}</th></tr></thead><tbody>
      ${rows.map((r) => `<tr><th>${niceDate(r.k)}</th>${cells(r)}</tr>`).join('')}
      <tr class="strong"><th>${t('total')}</th>${cells({ produced: tot('produced'), sold: tot('sold'), used: tot('used'), left: tot('left') })}</tr>
      </tbody></table></div>`;
    wireSteppers(el);
  }

  /* ---------- customer screens ---------- */
  function screenMyLog(el) {
    const dates = C.monthDates(view.month);
    const st = C.statement(myEntries(), S.me.payments, view.month);
    const offset = (C.parseKey(dates[0]).getDay() + 6) % 7; // Monday first
    el.innerHTML = `${stepper(niceMonth(view.month), 'month')}
      <div class="stats">${stat(t('litres'), st.litres)}${stat(t('days'), `<bdi dir="ltr">${st.days} / ${dates.length}</bdi>`)}${stat(t('monthAmount'), money(st.amount))}</div>
      <p class="muted center">${t('tapDay')}</p>
      <div class="calendar" dir="ltr">${'<span></span>'.repeat(offset)}${dates.map((k) => {
        const e = S.me.entries[k];
        return `<button data-day="${k}" ${k > today() ? 'disabled' : ''} class="${e ? (e.qty ? 'yes' : 'no') : ''} ${k === today() ? 'now' : ''}">
          <small>${Number(k.slice(8))}</small><b>${e ? (e.qty ? e.qty + 'L' : '✕') : ''}</b></button>`;
      }).join('')}</div>
      <button class="btn ghost" data-set>${t('mySettings')}: <bdi dir="ltr">${S.me.qty} L</bdi> · ${money(S.me.rate)}</button>`;
    wireSteppers(el);
    el.querySelectorAll('[data-day]').forEach((b) => { b.onclick = () => {
      const k = b.dataset.day;
      editEntry({ title: S.me.supplier || t('myLog'), date: k, current: S.me.entries[k], qty: S.me.qty, rate: S.me.rate,
        set: (v) => { if (v) S.me.entries[k] = v; else delete S.me.entries[k]; } });
    }; });
    $('[data-set]', el).onclick = () => openSheet(`<h2>${t('mySettings')}</h2><form>
      ${field(t('supplier'), 'supplier', S.me.supplier)}
      ${field(t('usualQty'), 'qty', S.me.qty, 'number', decimal)}
      ${field(t('rate'), 'rate', S.me.rate, 'number', decimal)}
      <button class="btn">${t('save')}</button></form>`, (s) => {
      $('form', s).onsubmit = (ev) => {
        ev.preventDefault();
        const f = ev.target;
        const qty = positive(f.qty.value); const rate = qty && positive(f.rate.value);
        if (!rate) return;
        Object.assign(S.me, { supplier: f.supplier.value.trim(), qty, rate });
        save(); sheet.close(); render();
      };
    });
  }

  function screenMyBill(el) {
    const st = C.statement(myEntries(), S.me.payments, view.month);
    el.innerHTML = `${stepper(niceMonth(view.month), 'month')}${billHtml(st, view.month)}${paymentsHtml(S.me.payments)}`;
    wireSteppers(el);
    wirePayments(el, S.me.payments, 'me', render);
  }

  /* ---------- shell ---------- */
  const ROLES = {
    delivery: [['today', screenToday], ['register', screenRegister], ['customers', screenCustomers]],
    farm: [['day', screenFarmDay], ['month', screenFarmMonth]],
    me: [['myLog', screenMyLog], ['bill', screenMyBill]],
  };

  function download(name, text, type) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type }));
    a.download = name; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  // A backup file can be edited by anyone, so check values that reach the page.
  const NUMBERS = ['qty', 'rate', 'amount', 'buffalo', 'cow', 'goat', 'home', 'calves', 'waste'];
  function checkField(k, v) {
    if (NUMBERS.includes(k) && !(Number.isFinite(v) && v >= 0)) throw new Error(k);
    if (k === 'freq' && v !== 'daily' && v !== 'alternate') throw new Error(k);
    return v;
  }

  function menu() {
    openSheet(`<h2>${t('settings')}</h2>
      <button class="btn ghost" data-role>${t('changeRole')}</button>
      <button class="btn ghost" data-backup>${t('backup')}</button>
      <label class="btn ghost">${t('restore')}<input type="file" accept=".json,application/json" hidden></label>`, (el) => {
      $('[data-role]', el).onclick = () => { S.role = null; save(); sheet.close(); render(); };
      $('[data-backup]', el).onclick = () => download(`dairy-trio-backup-${today()}.json`, JSON.stringify(S), 'application/json');
      $('input[type=file]', el).onchange = async (ev) => {
        try {
          const data = JSON.parse(await ev.target.files[0].text(), checkField);
          if (data.v !== 1 || !Array.isArray(data.customers) || !data.me) throw new Error('format');
          if (!confirm(t('restoreWarn'))) return;
          // Ids end up inside HTML attributes, so accept only the shape we create.
          const safe = (x) => /^[a-z0-9]+$/.test(x.id);
          if (![...data.customers, ...data.payments, ...data.me.payments].every(safe)) throw new Error('ids');
          S = Object.assign(blank(), data); save(); sheet.close(); render();
        } catch { alert(t('badFile')); }
      };
    });
  }

  function render() {
    document.documentElement.lang = S.lang;
    document.documentElement.dir = S.lang === 'ur' ? 'rtl' : 'ltr';
    $('#lang').textContent = S.lang === 'ur' ? 'English' : 'اردو';
    $('#menu').textContent = t('settings');
    const main = $('#main'); const nav = $('#tabs');
    if (!ROLES[S.role]) {
      nav.innerHTML = '';
      main.innerHTML = `<h2 class="center">${t('who')}</h2>${[['delivery', 'roleDelivery'], ['farm', 'roleFarm'], ['me', 'roleMe']]
        .map(([r, k]) => `<button class="role" data-r="${r}"><b>${t(k)}</b><small>${t(k + 'Hint')}</small></button>`).join('')}`;
      main.querySelectorAll('[data-r]').forEach((b) => { b.onclick = () => { S.role = b.dataset.r; view.tab = null; save(); render(); }; });
      return;
    }
    const tabs = ROLES[S.role];
    const current = tabs.find(([k]) => k === view.tab) || tabs[0];
    view.tab = current[0];
    nav.innerHTML = tabs.map(([k]) => `<button data-tab="${k}" class="${k === view.tab ? 'on' : ''}">${t(k)}</button>`).join('');
    nav.querySelectorAll('button').forEach((b) => { b.onclick = () => { view.tab = b.dataset.tab; render(); }; });
    // Keep the grid where the user was scrolled after marking a cell.
    const old = $('.grid', main); const pos = old && [old.scrollLeft, old.scrollTop];
    current[1](main);
    const grid = $('.grid', main);
    if (grid && pos) [grid.scrollLeft, grid.scrollTop] = pos;
    else if (grid) $('th.now', grid)?.scrollIntoView({ inline: 'center', block: 'nearest' });
  }

  $('#lang').onclick = () => { S.lang = S.lang === 'ur' ? 'en' : 'ur'; save(); render(); };
  $('#menu').onclick = menu;
  render();

  // Ask the browser not to evict the register when the phone runs low on space.
  navigator.storage?.persist?.();
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js');
})();
