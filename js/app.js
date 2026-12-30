// UI layer. All state lives in one object saved to localStorage: no server, so the
// app works with no signal. Records carry ids so they can be synced later.
(function () {
  'use strict';
  const C = Core;
  const today = () => C.dateKey(new Date());
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

  /* ---------- state ---------- */
  // window.PREVIEW swaps in a store that forgets everything, for showing the app around.
  const memory = new Map();
  const store = window.PREVIEW ? { getItem: (k) => memory.get(k) ?? null, setItem: (k, v) => memory.set(k, v), removeItem: (k) => memory.delete(k) } : localStorage;
  const A = createAccounts(store, C);
  const LANG = 'dairytrio.lang';
  let demo = false, person = null, S = C.blank(), grouped = null;
  S.lang = store.getItem(LANG) === 'ur' ? 'ur' : 'en';
  const view = { door: null, mode: null, tab: null, date: today(), month: C.monthOf(today()), shift: new Date().getHours() < 14 ? 'am' : 'pm', day: false, other: false, left: false, q: '' };   // day: the round shows one day's homes, not its calendar

  // Milk is often bought "by the kilo", with 1 kg meaning 1 litre. The choice swaps labels, never numbers.
  let unit = store.getItem('dairytrio.unit') === 'kg' ? 'kg' : 'litre';
  const t = (k) => ((unit === 'kg' && KG[k]) || STRINGS[k] || [k, k])[S.lang === 'ur' ? 1 : 0];
  // "seen" is the saved register as this copy last read or wrote it.
  let seen = null;
  const parsed = (text) => { try { return C.normalise(JSON.parse(text)); } catch { return null; } };
  // Brings in whatever another open copy saved. Language and which screen you are on stay yours.
  function mergeOthers() {
    const now = A.raw(person.id);
    if (now === seen) return false;
    const theirs = parsed(now), base = parsed(seen) || C.blank();
    seen = now;
    if (!theirs) return false;
    const { role, lang } = S;
    S = Object.assign(C.merge(base, S, theirs), { role, lang });
    grouped = null;
    return true;
  }
  function save() {
    grouped = null;
    if (demo || !person || !A.get(person.id)) return;
    mergeOthers();
    try { A.save(person.id, S); seen = A.raw(person.id); syncSoon(); } catch { toast(t('saveFailed')); }
  }
  // Every change goes through here: act at once, then offer Undo.
  // Quicker on a doorstep than an "Are you sure?" before each tap.
  function change(msg, fn, after) {
    const before = JSON.stringify(S);
    fn();
    const done = JSON.stringify(S);
    save(); render(); after?.();
    toast(msg, () => {
      const { role, lang } = S;
      S = Object.assign(C.merge(JSON.parse(done), JSON.parse(before), S), { role, lang });
      save(); render(); after?.();
    });
  }

  /* ---------- small helpers ---------- */
  // Everything typed by a user is escaped before it goes into HTML.
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const num = (n) => C.round2(n).toLocaleString('en-PK');
  const moneyText = (n) => `${n < 0 ? '−' : ''}${t('rs')} ${num(Math.abs(n))}`;
  const money = (n) => `<bdi>${moneyText(n)}</bdi>`;
  const lit = (n) => `<bdi>${num(n)} ${t('L')}</bdi>`;
  const locale = () => (S.lang === 'ur' ? 'ur-PK' : 'en-GB');
  const fmt = (k, o) => C.parseKey(k).toLocaleDateString(locale(), o);
  const niceDate = (k) => fmt(k, { weekday: 'short', day: 'numeric', month: 'short' });
  const niceMonth = (m) => fmt(m + '-01', { month: 'long', year: 'numeric' });
  // Browsers only offer Latin letters for short Urdu weekdays.
  const UR_DAYS = ['اتوار', 'پیر', 'منگل', 'بدھ', 'جمعرات', 'جمعہ', 'ہفتہ'];
  const weekday = (k) => (S.lang === 'ur' ? UR_DAYS[C.parseKey(k).getDay()] : fmt(k, { weekday: 'narrow' }));
  const $ = (sel, el = document) => el.querySelector(sel);
  const on = (el, sel, fn, ev = 'click') => el.querySelectorAll(sel).forEach((n) => n.addEventListener(ev, (e) => fn(n, e)));
  const sum = (list, f) => list.reduce((s, x) => s + f(x), 0);
  const inMonth = (list) => list.filter((x) => C.monthOf(x.date) === view.month);

  const PATHS = {
    round: '<circle cx="6" cy="17" r="3"/><circle cx="18" cy="17" r="3"/><path d="M6 17l4-7h5l3 7M13 6h3l2 4M9 17h6"/>',
    register: '<rect x="4" y="3" width="16" height="18" rx="1"/><path d="M9 3v18M4 9h16M4 15h16"/>',
    khata: '<rect x="3" y="6" width="18" height="12" rx="1"/><circle cx="12" cy="12" r="2.5"/><path d="M6 9v0M18 15v0"/>',
    houses: '<path d="M4 11l8-7 8 7v9H4zM10 20v-6h4v6"/>',
    milking: '<path d="M9 3h6M10 3v3l-3 4v10h10V10l-3-4V3M7 14h10"/>',
    month: '<rect x="4" y="5" width="16" height="16" rx="1"/><path d="M4 10h16M8 3v4M16 3v4"/>',
    costs: '<path d="M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6"/>',
    prev: '<path d="M15 5l-7 7 7 7"/>', next: '<path d="M9 5l7 7-7 7"/>', back: '<path d="M20 12H4M11 5l-7 7 7 7"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.5 1.5M17.5 17.5L19 19M5 19l1.5-1.5M17.5 6.5L19 5"/>', moon: '<path d="M20 14A8 8 0 0 1 10 4a8 8 0 1 0 10 10z"/>', x: '<path d="M6 6l12 12M18 6L6 18"/>',
    up: '<path d="M6 14l6-6 6 6"/>', down: '<path d="M6 10l6 6 6-6"/>', check: '<path d="M5 13l4 4L19 7"/>', plus: '<path d="M12 5v14M5 12h14"/>',
  };
  PATHS.bill = PATHS.costs;
  // Drawn in the text colour, so the logo suits any cover.
  const LOGO = '<svg viewBox="0 0 100 100" aria-hidden="true"><path fill="currentColor" d="M10 15.5H28A3 3 0 0 1 31 18.5V20.5A3 3 0 0 1 28 23.5H10A3 3 0 0 1 7 20.5V18.5A3 3 0 0 1 10 15.5ZM10 26.5H28Q35 31.5 35 41.5V55.5H3V41.5Q3 31.5 10 26.5ZM44.5 22.5H56.5A2.5 2.5 0 0 1 59 25V26A2.5 2.5 0 0 1 56.5 28.5H44.5A2.5 2.5 0 0 1 42 26V25A2.5 2.5 0 0 1 44.5 22.5ZM43.5 31.5H57.5Q57.5 38.5 62 44.5V55.5H39V44.5Q43.5 38.5 43.5 31.5ZM66 40.5H97L95.6 55.5H67.4ZM3 61.5H35V79.5Q35 84.5 30 84.5H8Q3 84.5 3 79.5ZM39 61.5H62V79.5Q62 84.5 57 84.5H44Q39 84.5 39 79.5ZM67.95 61.5H95.05L93.2 81.5Q93 84.5 90 84.5H73Q70 84.5 69.8 81.5Z"/></svg>';
  $('#mark').innerHTML = LOGO;
  const icon = (n) => `<svg class="i" viewBox="0 0 24 24" aria-hidden="true">${PATHS[n]}</svg>`;

  /* ---------- toast and sheet ---------- */
  const sheet = $('#sheet');
  let toastTimer;
  function toast(msg, undo) {
    $('#toast')?.remove();
    const el = document.createElement('div');
    el.id = 'toast'; el.setAttribute('role', 'status');
    el.innerHTML = `<span>${esc(msg)}</span>${undo ? `<button>${t('undo')}</button>` : ''}`;
    // An open dialog makes the rest of the page inert, so the toast must live inside it.
    (sheet.open ? sheet : document.body).append(el);
    if (undo) $('button', el).onclick = () => { el.remove(); undo(); };
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.remove(), 5000);
  }
  // "parent" is the sheet to return to, for sheets opened from another sheet.
  function openSheet(title, sub, html, wire, parent) {
    sheet.innerHTML = `<div class="sheet-head"><button class="iconbtn" data-close aria-label="${t('back')}">${icon('back')}</button>
      <div><h2>${title}</h2>${sub ? `<p>${sub}</p>` : ''}</div></div>${html}`;
    $('[data-close]', sheet).onclick = () => (parent ? parent() : sheet.close());
    wire?.(sheet);
    if (!sheet.open) sheet.showModal();
    // The dialog would otherwise focus the back arrow, which phones then show as selected.
    sheet.tabIndex = -1; sheet.focus();
    sheet.scrollTop = 0;
  }
  sheet.addEventListener('click', (e) => { if (e.target === sheet) sheet.close(); });

  const field = (label, name, value, type = 'text', extra = '') =>
    `<label>${label}<input name="${name}" type="${type}" value="${esc(value)}" ${extra}></label>`;
  const decimal = 'inputmode="decimal" step="any" min="0"';
  const numField = (label, name, value) => field(label, name, value, 'number', decimal);
  const dateField = (label, name, value, extra = '') => field(label, name, value, 'date', extra);
  const seg = (name, options, value) => `<div class="seg" role="group">${options.map((o) =>
    `<button type="button" data-${name}="${o}" aria-pressed="${o === value}">${t(o)}</button>`).join('')}</div>`;
  function positive(input) {
    const n = Number(input.value);
    if (n > 0) return n;
    toast(t('badNumber')); input.focus();
    return null;
  }
  const f = (form, name) => form.elements.namedItem(name);

  const stepper = (label, kind, atEnd) => `<div class="stepper">
    <button class="iconbtn" data-${kind}="-1" aria-label="${t('prev')}">${icon('prev')}</button><strong>${label}</strong>
    <button class="iconbtn" data-${kind}="1" aria-label="${t('next')}" ${atEnd ? 'disabled' : ''}>${icon('next')}</button></div>`;
  const dayStepper = () => stepper(view.date === today() ? `${t('today')}, ${niceDate(view.date)}` : niceDate(view.date), 'date', view.date >= today());
  const monthStepper = () => stepper(niceMonth(view.month), 'month', view.month >= C.monthOf(today()));
  function wireSteppers(el) {
    on(el, '[data-date]', (b) => { view.date = C.addDays(view.date, +b.dataset.date); render(); });
    on(el, '[data-month]', (b) => { view.month = C.addMonths(view.month, +b.dataset.month); render(); });
  }
  // One month of equal boxes, for the home and the rider. cell(day) gives [class, mark] for days up to today.
  const calendar = (cell) => {
    const dates = C.monthDates(view.month), now = today(), offset = (C.parseKey(dates[0]).getDay() + 6) % 7;   // Monday first
    return `<div class="calendar" dir="ltr">
      ${['2024-01-01', '2024-01-02', '2024-01-03', '2024-01-04', '2024-01-05', '2024-01-06', '2024-01-07'].map((k) => `<small>${weekday(k)}</small>`).join('')}
      ${'<span></span>'.repeat(offset)}${dates.map((k) => {
        const [cls, mark] = k > now ? ['', ''] : cell(k);
        return `<button data-day="${k}" ${k > now ? 'disabled' : ''} class="${cls} ${k === now ? 'now' : ''}"><small>${Number(k.slice(8))}</small><b>${mark}</b></button>`;
      }).join('')}${'<span></span>'.repeat((7 - (offset + dates.length) % 7) % 7)}</div>`;
  };
  const lines = (rows) => `<dl class="lines">${rows.map(([l, v, cls]) => `<div class="${cls || ''}"><dt>${l}</dt><dd>${v}</dd></div>`).join('')}</dl>`;

  // The can shows what is still unaccounted for. A rider reads it like the real one.
  const can = (level) => {
    const h = 58 * Math.max(0, Math.min(1, level || 0));
    return `<svg class="can" viewBox="0 0 70 96" aria-hidden="true"><defs><clipPath id="body"><path d="M12 40q0-8 9-14h28q9 6 9 14v46q0 5-5 5H17q-5 0-5-5z"/></clipPath></defs>
      <g clip-path="url(#body)"><rect class="steel" width="70" height="96"/><rect class="milk" y="${91 - h}" width="70" height="${h}"/></g>
      <path class="edge" d="M12 40q0-8 9-14h28q9 6 9 14v46q0 5-5 5H17q-5 0-5-5zM21 26v-8h28v8M17 18h36M24 18q0-10 11-10t11 10M12 52H6v18h6M58 52h6v18h-6"/></svg>`;
  };

  /* ---------- rider data ---------- */
  const eKey = (cid, date, shift, milk) => [cid, date, shift, milk].join('|');
  // Entries grouped by house, read once per change. Without this every house re-reads the
  // whole register, which made a tap take seconds after a few months of records.
  const byHouse = () => {
    if (!grouped) {
      grouped = new Map();
      for (const [k, e] of Object.entries(S.entries)) {
        const [cid, date, shift, milk] = k.split('|');
        if (!grouped.has(cid)) grouped.set(cid, []);
        grouped.get(cid).push({ cid, date, shift, milk, ...e });
      }
    }
    return grouped;
  };
  const entriesOf = (cid) => byHouse().get(cid) || [];
  const allEntries = () => [...byHouse().values()].flat();
  const house = (id) => S.customers.find((c) => c.id === id);
  const accountOf = (c, month) => C.statement(entriesOf(c.id), S.payments.filter((p) => p.cid === c.id), month);
  const dayTotal = (cid, date) => {
    const list = entriesOf(cid).filter((e) => e.date === date);
    return list.length ? C.round2(sum(list, (e) => e.qty)) : null;
  };

  /* ---------- entry editor (rider and household) ---------- */
  const QUICK = [0.25, 0.5, 0.75, 1, 1.5, 2, 3, 5];
  const qtyForm = (qty, rate) => `<form><div class="bigqty"><button type="button" class="iconbtn" data-step="-0.5" aria-label="-0.5">−</button>
      <input name="qty" type="number" ${decimal} value="${num(qty)}" aria-label="${t('litres')}"><span>${t('litres')}</span>
      <button type="button" class="iconbtn" data-step="0.5" aria-label="+0.5">+</button></div>
    <div class="chips">${QUICK.map((n) => `<button type="button" data-q="${n}">${n}</button>`).join('')}</div>
    <div class="two">${numField(t('rate'), 'rate', rate)}${numField(t('byRupees'), 'rupees', '')}</div>
    <button class="btn">${t('save')}</button></form>`;
  function wireQty(el, onSave) {
    const form = $('form', el), qty = f(form, 'qty'), rate = f(form, 'rate'), rupees = f(form, 'rupees');
    let exact = null;                                  // "Rs 100 of milk" must bill as exactly Rs 100
    on(el, '[data-q]', (b) => { qty.value = b.dataset.q; exact = null; });
    on(el, '[data-step]', (b) => { qty.value = Math.max(0, C.round2(Number(qty.value) + Number(b.dataset.step))); exact = null; });
    qty.addEventListener('input', () => { exact = null; });
    const fromRupees = () => { if (rupees.value > 0 && rate.value > 0) { exact = rupees.value / rate.value; qty.value = C.round2(exact); } };
    rupees.addEventListener('input', fromRupees);
    rate.addEventListener('input', fromRupees);
    form.onsubmit = (e) => {
      e.preventDefault();
      const q = positive(qty), r = q && positive(rate);
      if (r) onSave({ qty: exact ?? q, rate: r });
    };
  }

  // "from" is the shift whose entry was opened. Choosing the other shift then moves that entry, so one
  // delivery is never billed twice.
  function editDelivery(c, date, shift, milk, from = S.entries[eKey(c.id, date, shift, milk)] ? shift : null) {
    const plan = c.plan.find((p) => p.shift === shift && p.milk === milk)
      || c.plan.find((p) => p.milk === milk) || { ...c.plan[0], qty: 1 };
    const k = eKey(c.id, date, shift, milk), twice = C.SHIFTS.every((x) => c.plan.some((p) => p.shift === x && p.milk === milk));
    const old = from && from !== shift && !twice ? eKey(c.id, date, from, milk) : null;
    const cur = S.entries[k] || S.entries[old];
    const always = c.plan.length && c.plan.every((p) => p.shift === c.plan[0].shift) ? otherShift(c.plan[0].shift) : null;
    openSheet(esc(c.name), niceDate(date), `${seg('shift', C.SHIFTS, shift)}${seg('milk', C.MILKS, milk)}
      ${qtyForm(cur?.qty > 0 ? cur.qty : plan.qty, cur ? cur.rate : plan.rate)}
      <div class="two"><button class="btn line danger" data-none>${t('noMilk')}</button>
      ${cur ? `<button class="btn line" data-erase>${t('erase')}</button>` : ''}</div>
      ${always ? `<button class="btn line" data-always>${t(always === 'pm' ? 'alwaysPm' : 'alwaysAm')}</button>` : ''}`, (el) => {
      const set = (v) => { sheet.close(); change(`${c.name}: ${v ? (v.qty ? num(v.qty) + ' ' + t('L') : t('noMilk')) : t('deleted')}`,
        () => { if (old) delete S.entries[old]; if (v) S.entries[k] = v; else delete S.entries[k]; }); };
      wireQty(el, set);
      on(el, '[data-always]', () => { sheet.close(); change(`${c.name}: ${t(always)}`, () => house(c.id).plan.forEach((p) => { p.shift = always; })); });
      on(el, '[data-shift]', (b) => editDelivery(c, date, b.dataset.shift, milk, from));
      on(el, '[data-milk]', (b) => editDelivery(c, date, shift, b.dataset.milk));
      on(el, '[data-none]', () => set({ qty: 0, rate: cur?.rate || plan.rate }));
      on(el, '[data-erase]', () => set(null));
    });
  }

  /* ---------- rider: round ---------- */
  const otherShift = (s) => (s === 'am' ? 'pm' : 'am');
  // Every active home. One with no milk in this shift has no marks, and is listed apart, under the other shift's name.
  function roundStops() {
    const { date, shift } = view;
    return S.customers.filter((c) => c.active).map((c) => {
      const usual = C.planOn(c, date), due = C.isDue(c, date);
      const milks = new Set(usual.filter((p) => p.shift === shift).map((p) => p.milk));
      // Extra milk outside the usual plan still belongs on the round once marked.
      entriesOf(c.id).forEach((e) => { if (e.date === date && e.shift === shift) milks.add(e.milk); });
      const marks = [...milks].map((milk) => ({ milk, entry: S.entries[eKey(c.id, date, shift, milk)],
        plan: usual.find((p) => p.shift === shift && p.milk === milk) }))
        .map((m) => ({ ...m, done: m.entry ? shift : m.plan && C.writtenIn(S, c, date, m.plan) }))
        .filter((m) => m.entry || m.done !== shift);           // another milk stood in for this one
      const later = due && usual.some((p) => p.shift !== shift && !C.writtenIn(S, c, date, p));
      return { c, marks, due, usual, later, open: due && marks.some((m) => m.plan && !m.done) };
    });
  }
  // With no load written, what is left in the can is unknown, so it is not shown. It is never less than nothing.
  const inCan = (loaded, given) => lit(Math.max(0, loaded - given));
  const canLines = (loaded, given) => lines(loaded ? [[t('loaded'), lit(loaded)], [t('given'), lit(given)], [t('inCan'), inCan(loaded, given), 'strong']] : [[t('givenToday'), lit(given), 'strong']]);
  // Round opens on the month, like the home's calendar. Tapping a day opens that day's homes.
  function screenRound(el) {
    if (!S.customers.length) return emptyHouses(el);
    if (view.day) return screenRoundDay(el);
    const now = today(), left = C.roundDay(S, now).left;
    // The can holds today's milk, morning and evening together.
    const loaded = sum(S.loads.filter((l) => l.date === now), (l) => l.qty), given = sum(allEntries().filter((e) => e.date === now), (e) => e.qty);
    el.innerHTML = `<section class="canbox">${can(loaded ? (loaded - given) / loaded : 0)}
        <div>${canLines(loaded, given)}
        <button class="textbtn" data-load>${icon('plus')}${t('addLoad')}</button></div></section>
      ${loaded && given > loaded ? `<p class="note danger">${t('overCan')}</p>` : ''}
      <button class="btn" data-day="${now}">${t('todayHomes')}${left ? ` (${left} ${t('leftHomes')})` : ''}</button>
      ${awayToday().length ? `<button class="textbtn" data-away>${t('awayPop')}: ${awayToday().length}. ${t('check')}</button>` : ''}
      ${asksLine()}
      ${monthStepper()}${calendar((k) => {
        const d = C.roundDay(S, k);
        return !d.homes ? ['', ''] : !d.left ? ['yes', '✓'] : [k < now ? 'gapday' : '', d.left];
      })}<p class="note">${t('roundHint')}</p>`;
    wireSteppers(el);
    on(el, '[data-day]', (b) => { Object.assign(view, { date: b.dataset.day, day: true, left: false, q: '', other: false, ...(b.dataset.day === now ? { shift: clockShift() } : {}) }); render(); scrollTo(0, 0); });
    on(el, '[data-load]', () => { view.date = now; view.shift = clockShift(); shiftsOf(now); editLoads(); });
    on(el, '[data-away]', () => checkAway());
    on(el, '[data-asks]', checkAsks);
  }
  const clockShift = () => (new Date().getHours() < 14 ? 'am' : 'pm');
  // Morning and evening are offered only to a rider who uses both; with one in use, that one is chosen.
  function shiftsOf(date) {
    const used = C.SHIFTS.filter((s) => S.customers.some((c) => c.active && c.plan.some((p) => p.shift === s))
      || allEntries().some((e) => e.date === date && e.shift === s) || S.loads.some((l) => l.date === date && l.shift === s));
    if (used.length === 1) view.shift = used[0];
    return used;
  }
  // Back to the month the open day belongs to.
  function closeDay() {
    if (view.day) view.month = C.monthOf(view.date);
    view.day = false;
  }
  const dropLine = (c, date) => { const at = C.dropAt(c, date); return at ? `<small class="drop">${t('leaveAt')}: <bdi>${esc(at)}</bdi></small>` : ''; };
  const asksLine = () => (asks.length && online() ? `<button class="textbtn" data-asks>${t('asksTitle')}: ${asks.length}. ${t('check')}</button>` : '');
  function screenRoundDay(el) {
    const { date } = view, used = shiftsOf(date), { shift } = view;
    const all = roundStops(), stops = all.filter((s) => s.marks.length), others = all.filter((s) => !s.marks.length);
    const later = all.filter((s) => s.later).length, next = otherShift(shift);      // still to write in the other shift
    const loads = S.loads.filter((l) => l.date === date && l.shift === shift);
    const loaded = sum(loads, (l) => l.qty);
    const given = sum(allEntries().filter((e) => e.date === date && e.shift === shift), (e) => e.qty);
    const open = stops.filter((s) => s.open);
    const q = view.q.trim().toLowerCase();
    const shown = stops.filter((s) => (!view.left || s.open) && (!q || (s.c.name + ' ' + s.c.area).toLowerCase().includes(q)));
    el.innerHTML = `<button class="btn line" data-calendar>${icon('month')}&nbsp;${t('wholeMonth')}</button>${dayStepper()}${asksLine()}${used.length > 1 ? seg('shift', C.SHIFTS, shift) : ''}
      ${open.length ? `<button class="btn" data-rest>${icon('check')}&nbsp;${t(open.length === stops.filter((s) => s.due && s.marks.some((m) => m.plan)).length ? 'allGot' : 'markRest')} (${open.length})</button>`
        : later && used.length > 1 ? `${stops.some((s) => s.marks.some((m) => m.done)) ? `<p class="note ok">${t(shift + 'Done')}</p>` : ''}<button class="btn" data-shift="${next}">${t(next + 'Homes')} (${later} ${t('leftHomes')})</button>`
        : !later && stops.some((s) => s.marks.some((m) => m.done)) ? `<p class="note ok">${t('roundDone')}</p>` : ''}
      <div class="canline"><button class="textbtn" data-load>${icon('plus')}${t('addLoad')}</button>${loaded ? `<span>${t('inCan')} <b>${inCan(loaded, given)}</b></span>` : ''}</div>
      ${loaded && given > loaded ? `<p class="note danger">${t('overCan')}</p>` : ''}
      ${stops.length > 8 ? `<div class="tools"><input type="search" placeholder="${t('search')}" aria-label="${t('search')}" value="${esc(view.q)}">
        <button class="toggle" data-left aria-pressed="${view.left}">${t('remaining')} <b>${open.length}</b></button></div>` : ''}
      <ol class="page">${shown.map((s) => `<li class="${s.due || s.marks.some((m) => m.entry) ? '' : 'faded'}">
        <span class="no">${S.customers.indexOf(s.c) + 1}</span>
        <button class="who" data-open="${s.c.id}"><b>${esc(s.c.name)}</b><small>${esc(s.c.area)}</small>${dropLine(s.c, date)}</button>
        <span class="marks">${s.marks.map((m) => {
          const id = `data-c="${s.c.id}" data-m="${m.milk}"`;
          const kind = m.milk === 'mix' ? '' : `<small>${t(m.milk)}</small>`;
          if (m.entry) return `<button class="mark ${m.entry.qty ? 'yes' : 'no'}" data-edit ${id}>${m.entry.qty ? lit(m.entry.qty) : t('noMilk')}${kind}</button>`;
          if (!s.due) return `<button class="mark off" data-edit ${id}>${t(C.isAway(s.c, date) ? 'away' : 'notToday')}</button>`;
          if (m.done) return `<button class="mark off" data-edit ${id} data-s="${otherShift(shift)}">✓ ${t(otherShift(shift))}</button>`;
          return `<button class="mark" data-give ${id}>${lit(m.plan.qty)}${kind}</button>`;
        }).join('')}</span></li>`).join('')}</ol>
      ${shown.length ? '' : `<p class="empty">${t(!stops.length ? 'noHouseShift' : q ? 'noMatch' : later ? shift + 'Done' : 'roundDone')}</p>`}
      ${others.length ? `<button class="btn line" data-other aria-expanded="${view.other}">${t(shift === 'am' ? 'pmHomes' : 'amHomes')} (${others.length})&nbsp;${icon(view.other ? 'up' : 'down')}</button>` : ''}
      ${others.length && view.other ? `<p class="note">${t(shift === 'am' ? 'giveNowAm' : 'giveNowPm')}</p><ol class="page">${others.map((s) => `<li class="${s.due ? '' : 'faded'}"><span class="no">${S.customers.indexOf(s.c) + 1}</span>
        <button class="who" data-open="${s.c.id}"><b>${esc(s.c.name)}</b><small>${esc(s.c.area)}</small>${dropLine(s.c, date)}</button>
        <span class="marks">${!s.due ? `<button class="mark off" data-open="${s.c.id}">${t(C.isAway(s.c, date) ? 'away' : 'notToday')}</button>` : s.usual.map((p) => (C.writtenIn(S, s.c, date, p)
          ? `<button class="mark off" data-open="${s.c.id}" data-s="${p.shift}">✓ ${t(p.shift)}</button>`
          : `<button class="mark" data-give data-c="${s.c.id}" data-m="${p.milk}">${lit(p.qty)}${p.milk === 'mix' ? '' : `<small>${t(p.milk)}</small>`}</button>`)).join('')}</span></li>`).join('')}</ol>` : ''}`;
    wireSteppers(el);
    on(el, '[data-shift]', (b) => { view.shift = b.dataset.shift; render(); });
    on(el, '[data-other]', () => { view.other = !view.other; render(); });
    on(el, '[data-calendar]', goUp);
    on(el, '[data-asks]', checkAsks);
    on(el, '[data-left]', () => { view.left = !view.left; render(); });
    on(el, '[type=search]', (i) => {
      view.q = i.value; render();
      const n = $('[type=search]', el); n.focus(); n.setSelectionRange(n.value.length, n.value.length);
    }, 'input');
    const give = (c, p) => { S.entries[eKey(c.id, date, shift, p.milk)] = { qty: p.qty, rate: p.rate }; };
    on(el, '[data-give]', (b) => {
      const c = house(b.dataset.c), p = c.plan.find((x) => x.shift === shift && x.milk === b.dataset.m) || c.plan.find((x) => x.milk === b.dataset.m);
      change(`${c.name}: ${num(p.qty)} ${t('L')}`, () => give(c, p));
    });
    on(el, '[data-rest]', () => change(`${open.length} ${t('marked')}`,
      () => open.forEach((s) => s.marks.forEach((m) => { if (m.plan && !m.done) give(s.c, m.plan); }))));
    on(el, '[data-edit]', (b) => editDelivery(house(b.dataset.c), date, b.dataset.s || shift, b.dataset.m));
    on(el, '[data-open]', (b) => { const s = all.find((x) => x.c.id === b.dataset.open), at = b.dataset.s;
      const e = at && entriesOf(s.c.id).find((x) => x.date === date && x.shift === at);
      editDelivery(s.c, date, at || shift, e?.milk || s.marks[0]?.milk || s.c.plan[0]?.milk || 'mix'); });
    on(el, '[data-load]', () => editLoads());
  }

  function editLoads() {
    const { date, shift } = view;
    const loads = S.loads.filter((l) => l.date === date && l.shift === shift);
    const last = S.loads.filter((l) => !l.own).pop();
    const loaded = sum(loads, (l) => l.qty), given = sum(allEntries().filter((e) => e.date === date && e.shift === shift), (e) => e.qty);
    openSheet(t('addLoad'), `${niceDate(date)}, ${t(shift)}`, `${loaded ? canLines(loaded, given) : ''}${recordList(loads.map((l) => ({ id: l.id, label: esc(l.own ? farmTitle() : l.farm), value: `${lit(l.qty)} ${money(l.qty * l.rate)}` })))}
      ${linked() ? `<button class="btn" data-own>${t('fromMyFarm')}</button><h3>${t('otherFarms')}</h3>` : ''}
      <form>${nameField(t('farmName'), S.loads.filter((l) => !l.own).map((l) => l.farm), last?.farm)}
      <div class="two">${numField(t('litres'), 'qty', '')}${numField(t('rate'), 'rate', last?.rate || '')}</div>
      <button class="btn">${t('save')}</button></form>`, (el) => {
      on(el, 'form', (form, e) => {
        e.preventDefault();
        const farm = nameOf(form), qty = farm && positive(f(form, 'qty')), rate = qty && positive(f(form, 'rate'));
        if (!rate) return;
        sheet.close(); change(t('saved'), () => S.loads.push({ id: uid(), date, shift, farm, qty, rate }));
      }, 'submit');
      on(el, '[data-own]', () => ownMilk(date, shift));
      wireDelete(el, () => S.loads, editLoads);
    });
  }

  /* ---------- farm and round under one person ---------- */
  const roles = () => (demo ? ['farm', 'delivery', 'me'] : person?.roles || []);
  const linked = () => roles().includes('farm') && roles().includes('delivery');
  const farmTitle = () => S.farm.name || t('myFarm');
  function ownMilk(date, shift) {
    const before = [...S.loads].reverse().find((l) => l.own) || S.loads[S.loads.length - 1];
    openSheet(`${esc(farmTitle())} → ${t('myRound')}`.replace('→', S.lang === 'ur' ? '←' : '→'), niceDate(date), `${seg('shift', C.SHIFTS, shift)}
      ${lines([[t('farmHas'), lit(C.farmDay(S.farm.days[date]).left)]])}<form><div class="two">${numField(t('litres'), 'qty', '')}${numField(t('ownRate'), 'rate', before?.rate || '')}</div>
      <p class="note">${t('ownHint')}</p><button class="btn">${t('save')}</button></form>`, (el) => {
      on(el, '[data-shift]', (b) => ownMilk(date, b.dataset.shift));
      on(el, 'form', (form, e) => {
        e.preventDefault();
        const qty = positive(f(form, 'qty')), rate = qty && positive(f(form, 'rate'));
        if (rate) { sheet.close(); change(t('saved'), () => C.sendOwn(S, { id: uid(), date, shift, qty, rate })); }
      }, 'submit');
    });
  }
  function screenBoth(el) {
    const b = C.business(S, view.month);
    el.innerHTML = `${monthStepper()}<div class="headline"><span>${t('totalProfit')}</span><strong class="${b.profit < 0 ? 'danger' : ''}">${money(b.profit)}</strong></div>
      <h3>${t('moneyPath')}</h3>${lines([[t('toHouses'), money(b.houses)], [t('otherRiders'), money(b.riders)], [t('otherFarms'), money(-b.bought)],
        [t('farmCosts'), money(-b.farmCosts)], [t('roundCosts'), money(-b.roundCosts)], [t('totalProfit'), money(b.profit), 'strong']])}
      <h3>${t('milkPath')}</h3>${lines([[t('produced'), lit(b.produced)], [t('myRound'), lit(b.sent)], [t('otherRiders'), lit(b.soldRiders)], [t('used'), lit(b.used)],
        [t('left'), lit(b.produced - b.sent - b.soldRiders - b.used), 'strong'], [t('otherFarms'), lit(b.boughtLitres)], [t('toHouses'), lit(b.delivered), 'strong']])}
      <button class="btn" data-own>${t('toMyRound')}</button>`;
    wireSteppers(el);
    on(el, '[data-own]', () => ownMilk(today(), view.shift));
  }

  // Shared by loads, sales, payments and costs.
  const recordList = (rows) => (rows.length ? `<ul class="records">${rows.map((r) => `<li><span>${r.label}</span><b>${r.value}</b>
    <button class="textbtn danger" data-del="${esc(r.id)}">${t('delete')}</button></li>`).join('')}</ul>` : '');
  const wireDelete = (el, list, refresh) => on(el, '[data-del]', (b) => change(t('deleted'),
    () => { const l = list(); l.splice(l.findIndex((x) => x.id === b.dataset.del), 1); C.removeOwn(S, b.dataset.del); }, refresh));
  const nameField = (label, names, value = '') => `${field(label, 'who', value, 'text', 'list="names" maxlength="60" autocomplete="off"')}
    <datalist id="names">${[...new Set(names)].map((n) => `<option value="${esc(n)}">`).join('')}</datalist>`;
  function nameOf(form) {
    const i = f(form, 'who');
    if (i.value.trim()) return i.value.trim();
    toast(t('needName')); i.focus(); return '';
  }

  /* ---------- rider: register ---------- */
  // Paper layout: one row per house, one column per day of the month.
  function screenRegister(el) {
    if (!S.customers.length) return emptyHouses(el);
    const dates = C.monthDates(view.month), now = today();
    const cells = {};
    allEntries().forEach((e) => { if (C.monthOf(e.date) === view.month) { const k = e.cid + '|' + e.date; cells[k] = C.round2((cells[k] || 0) + e.qty); } });
    // Stopped houses stay visible in months where they have records.
    const rows = S.customers.filter((c) => c.active || dates.some((k) => cells[c.id + '|' + k] !== undefined));
    const st = Object.fromEntries(rows.map((c) => [c.id, C.statement(entriesOf(c.id), [], view.month)]));
    el.innerHTML = `${monthStepper()}<div class="grid" tabindex="0"><table><thead><tr><th>${t('name')}</th>
      ${dates.map((k) => `<th class="${k === now ? 'now' : ''}">${Number(k.slice(8))}<small>${weekday(k)}</small></th>`).join('')}
      <th>${t('litres')}</th><th>${t('rs')}</th></tr></thead><tbody>
      ${rows.map((c) => `<tr><th><button dir="auto" data-acc="${c.id}">${esc(c.name)}</button></th>${dates.map((k) => {
        const v = cells[c.id + '|' + k], due = k <= now && c.active && C.isDue(c, k);
        return `<td class="${k === now ? 'now' : ''} ${v === 0 ? 'no' : ''}">${k > now ? '' : `<button data-cell="${c.id}|${k}" aria-label="${esc(c.name)} ${Number(k.slice(8))}">${v === undefined ? (due ? '<i class="gap"></i>' : '') : v || '✕'}</button>`}</td>`;
      }).join('')}<td class="sum">${num(st[c.id].litres)}</td><td class="sum">${num(st[c.id].amount)}</td></tr>`).join('')}
      </tbody><tfoot><tr><th>${t('total')}</th>${dates.map((k) => `<td>${k > now ? '' : num(sum(rows, (c) => cells[c.id + '|' + k] || 0))}</td>`).join('')}
      <td class="sum">${num(sum(rows, (c) => st[c.id].litres))}</td><td class="sum">${num(sum(rows, (c) => st[c.id].amount))}</td></tr></tfoot></table></div>
      <button class="btn line" data-csv>${t('exportCsv')}</button>`;
    wireSteppers(el);
    on(el, '[data-cell]', (b) => {
      const [cid, date] = b.dataset.cell.split('|'), c = house(cid);
      const e = entriesOf(cid).find((x) => x.date === date) || c.plan[0];
      editDelivery(c, date, e.shift, e.milk);
    });
    on(el, '[data-acc]', (b) => houseAccount(house(b.dataset.acc)));
    on(el, '[data-csv]', () => {
      const head = ['Name', 'Address', ...dates.map((k) => Number(k.slice(8))), unit === 'kg' ? 'Kg' : 'Litres', 'Amount'];
      const body = rows.map((c) => [c.name, c.area, ...dates.map((k) => cells[c.id + '|' + k] ?? ''), st[c.id].litres, st[c.id].amount]);
      // The leading BOM makes Excel read Urdu names correctly.
      download(`dairy-register-${view.month}.csv`, new Blob(['\ufeff' + [head, ...body].map((r) => r.map(C.csvCell).join(',')).join('\r\n')], { type: 'text/csv' }));
    });
  }

  /* ---------- accounts and bills ---------- */
  const billRows = (st, month) => [[t('daysInMonth'), C.daysInMonth(month)], [t('daysMilk'), st.days], [t('daysNo'), st.noMilk],
    [t('litres'), num(st.litres)], [t('thisMonth'), money(st.amount)], [t('previous'), money(st.previous)],
    [t('paid'), money(st.paid)], [t('due'), money(st.due), 'strong']];
  const balance = (n) => (Math.abs(n) < 0.5 ? `<span class="okc">${t('clear')}</span>`
    : n < 0 ? `<span class="okc">${money(-n)} ${t('advance')}</span>` : money(n));

  const payForm = (due) => `<form class="pay"><div class="two">${numField(t('amount'), 'amount', due > 0 ? C.round2(due) : '')}${dateField(t('date'), 'date', today(), `required max="${today()}"`)}</div>
    <button class="btn line">${t('addPayment')}</button></form>`;
  function wirePay(el, list, extra, refresh) {
    on(el, 'form.pay', (form, e) => {
      e.preventDefault();
      const amount = positive(f(form, 'amount'));
      if (amount) change(t('saved'), () => list().push({ id: uid(), date: f(form, 'date').value, amount, ...extra }), refresh);
    }, 'submit');
    wireDelete(el, list, refresh);
  }
  const payRecords = (list) => {
    const rows = inMonth(list).sort((a, b) => a.date.localeCompare(b.date)).map((p) => ({ id: p.id, label: niceDate(p.date), value: money(p.amount) }));
    return `<h3>${t('payments')}</h3>${recordList(rows)}`;
  };

  // Off for now: the WhatsApp bill goes out as plain text. Set to true to add the compare link again.
  const BILL_LINK = false;
  function houseAccount(c0) {
    const c = house(c0.id);
    if (!c) return;                                       // an undo may have removed the house
    const month = view.month, st = accountOf(c, month);
    const days = {};
    entriesOf(c.id).forEach((e) => { if (C.monthOf(e.date) === month) { const d = Number(e.date.slice(8)); days[d] = C.round2((days[d] || 0) + e.qty); } });
    const link = `${location.href.split('#')[0]}#b=${C.encodeBill({ from: S.name, to: c.name, month, days, amount: st.amount, previous: st.previous, paid: st.paid, due: st.due })}`;
    const message = [c.name, niceMonth(month), `${t('daysMilk')}: ${st.days}`, `${t('litres')}: ${num(st.litres)}`, `${t('thisMonth')}: ${moneyText(st.amount)}`,
      `${t('previous')}: ${moneyText(st.previous)}`, `${t('paid')}: ${moneyText(st.paid)}`, `*${t('due')}: ${moneyText(st.due)}*`, ...(BILL_LINK ? ['', t('checkLink'), link] : [])].join('\n');
    // A home that has not joined yet gets its joining link under the bill, so the rider has nothing extra to send.
    let invite = '';
    if (online() && linkState(c.id) !== 'off') linkFor(c).then((h) => { if (!h.home) invite = `\n\n${t('billLink')}\n${joinUrl(h)}`; }).catch(() => {});
    openSheet(esc(c.name), niceMonth(month), `${lines(billRows(st, month))}
      <button class="btn wa" data-bill>${t('sendBill')}</button>
      ${CL.ready && person ? `<button class="btn line" data-share="${c.id}">${t('shareHome')}</button>` : ''}
      ${payRecords(S.payments.filter((p) => p.cid === c.id))}${payForm(st.due)}`, (el) => {
      wirePay(el, () => S.payments, { cid: c.id }, () => houseAccount(c));
      on(el, '[data-share]', () => shareHouse(c));
      markJoined(); syncSoon();                                // what is known now, then ask again
      // One send: the picture, with the written bill as its caption. It is drawn as the sheet opens,
      // because phones only allow sharing straight from a tap, with no waiting in between.
      const plain = billRows(st, month).slice(1, -1).map(([l, v]) => [l, String(v).replace(/<[^>]+>/g, '')]);
      // Canvas does not wait for web fonts by itself.
      const picture = Promise.all(['700 40px "Anek Latin"', '500 40px "Noto Nastaliq Urdu"'].map((x) => document.fonts.load(x, 'aا'))).catch(() => {})
        .then(() => drawBill({ C, t, rtl: S.lang === 'ur', title: c.name, from: S.name, month, monthName: niceMonth(month), days, rows: plain, due: moneyText(st.due) }));
      let file;
      picture.then((blob) => { file = new File([blob], `milk-bill-${month}.png`, { type: 'image/png' }); });
      on(el, '[data-bill]', () => {
        const words = message + invite, chat = `https://wa.me/${C.waNumber(c.phone)}?text=${encodeURIComponent(words)}`;
        if (invite) linkSent(c.id);
        if (file && navigator.canShare?.({ files: [file] })) return void navigator.share({ files: [file], text: words }).catch(() => {});
        if (file) download(file.name, file);             // cannot share files: save it, then open the chat
        window.open(chat, '_blank', 'noopener');
      });
    });
  }

  // One ledger for people known by name: farms a rider buys from, riders a farm sells to.
  function nameAccounts(items, paid) {
    const names = [...new Set([...items, ...paid].map((x) => x.name))];
    return names.map((name) => ({ name, items: items.filter((x) => x.name === name), paid: paid.filter((x) => x.name === name) }))
      .map((a) => ({ ...a, st: C.statement(a.items, a.paid, view.month) })).sort((a, b) => b.st.due - a.st.due);
  }
  function nameAccount(name, items, paid) {
    const st = C.statement(items().filter((x) => x.name === name), paid().filter((x) => x.name === name), view.month);
    openSheet(esc(name), niceMonth(view.month), `${lines(billRows(st, view.month).filter((_, i) => i !== 0 && i !== 2))}
      ${payRecords(paid().filter((p) => p.name === name))}${payForm(st.due)}`,
    (el) => wirePay(el, paid, { name }, () => nameAccount(name, items, paid)));
  }
  const accountList = (rows) => `<ul class="page plain">${rows.map((r) => `<li><button class="who" ${r.attr}><b>${esc(r.name)}</b><small>${r.sub || ''}</small></button>
    <button class="balance" ${r.attr}>${balance(r.due)}</button></li>`).join('')}</ul>`;

  const loadItems = () => S.loads.filter((l) => !l.own).map((l) => ({ ...l, name: l.farm }));
  function screenKhata(el) {
    const houses = S.customers.map((c) => ({ c, st: accountOf(c, view.month) }))
      .filter((x) => x.c.active || Math.abs(x.st.due) >= 0.5).sort((a, b) => b.st.due - a.st.due);
    const farms = nameAccounts(loadItems(), S.farmPaid);
    const m = C.riderMonth(S, view.month);
    // Only for a rider who buys milk; a farmer's figures are on the farm's Costs screen.
    const p = C.riderPrices(S, view.month);
    el.innerHTML = `${monthStepper()}
      <div class="headline"><span>${t('toCollect')}</span><strong>${money(sum(houses, (x) => Math.max(0, x.st.due)))}</strong></div>
      ${houses.length ? accountList(houses.map((x) => ({ attr: `data-acc="${x.c.id}"`, name: x.c.name, sub: esc(x.c.area), due: x.st.due }))) : `<p class="empty">${t('noHouses')}</p>`}
      ${farms.length ? `<h3>${t('iOwe')}</h3>${accountList(farms.map((x) => ({ attr: `data-farm="${esc(x.name)}"`, name: x.name, sub: lit(x.st.litres), due: x.st.due })))}` : ''}
      <h3>${t('thisMonth')}</h3>${lines([[t('sales'), money(m.sales)], ...(m.bought || !m.missing ? [[t('bought'), money(m.bought)]] : []),
        ...(m.guess ? [[`${t('notWritten')} (${lit(m.missing)})`, `${t('about')} ${money(m.guess)}`]] : []), [t('costs'), money(m.costs)],
        ...(m.left === null ? [] : [[t('leftOver'), `${m.missing ? t('about') + ' ' : ''}${money(m.left)}`, m.left < 0 ? 'strong danger' : 'strong']])])}
      ${m.missing ? `<p class="note">${t(m.left === null ? 'noLoads' : 'someLoads')}</p>` : ''}
      ${p.buy && !roles().includes('farm') ? `<h3>${t('perLitre')}</h3>${lines([[t('avgBuy'), money(p.buy)], ...(p.sell ? [[t('avgSell'), money(p.sell)], [t('margin'), money(p.margin), p.margin < 0 ? 'strong danger' : 'strong']] : [])])}` : ''}
      <button class="btn line" data-cost>${t('addCost')}</button>`;
    wireSteppers(el);
    on(el, '[data-acc]', (b) => houseAccount(house(b.dataset.acc)));
    on(el, '[data-farm]', (b) => nameAccount(b.dataset.farm, loadItems, () => S.farmPaid));
    on(el, '[data-cost]', () => costSheet(() => S.costs, ['petrol', 'repair', 'other']));
  }

  const costRows = (list) => recordList(inMonth(list).sort((a, b) => b.date.localeCompare(a.date))
    .map((x) => ({ id: x.id, label: `${esc(t(x.cat))}<small>${niceDate(x.date)}</small>`, value: money(x.amount) })));
  function costSheet(list, cats, cat = cats[0], keep = {}) {
    openSheet(t('addCost'), niceMonth(view.month), `${seg('cat', cats, cat)}<form>
      <div class="two">${numField(t('amount'), 'amount', keep.amount || '')}${dateField(t('date'), 'date', keep.date || today(), `required max="${today()}"`)}</div>
      <button class="btn">${t('save')}</button></form>${costRows(list())}`, (el) => {
      const form = $('form', el);
      on(el, '[data-cat]', (b) => costSheet(list, cats, b.dataset.cat, { amount: f(form, 'amount').value, date: f(form, 'date').value }));
      form.onsubmit = (e) => {
        e.preventDefault();
        const amount = positive(f(form, 'amount'));
        if (!amount) return;
        sheet.close(); change(t('saved'), () => list().push({ id: uid(), date: f(form, 'date').value, cat, amount }));
      };
      wireDelete(el, list, () => costSheet(list, cats, cat));
    });
  }

  /* ---------- price check ---------- */
  // The seller sets any price. This only points out a price below what the milk costs:
  // the farm's cost per litre for a farmer, otherwise the last rate paid to a farm.
  function floorRate() {
    if (roles().includes('farm')) return { key: 'lowCost', rate: C.farmPrices(S, C.monthOf(today())).cost };
    const last = S.loads.filter((l) => !l.own).sort((a, b) => a.date.localeCompare(b.date)).pop();
    return { key: 'lowBuy', rate: last?.rate || 0 };
  }
  const lowText = (rate) => { const low = floorRate(); return rate > 0 && rate < low.rate ? `${t(low.key)}: ${money(low.rate)}` : ''; };
  // Shows the warning under a form while a rate is typed.
  function watchRates(form, note) {
    const check = () => {
      const rates = [...form.querySelectorAll('[name=rate]')].map((i) => Number(i.value)).filter((n) => n > 0);
      note.innerHTML = rates.length ? lowText(Math.min(...rates)) : '';
    };
    form.addEventListener('input', check); check();
  }

  /* ---------- rider: houses ---------- */
  function emptyHouses(el) {
    el.innerHTML = `<div class="start">${can(0.6)}<p>${t('noHouses')}</p><button class="btn" data-add>${t('addHouse')}</button></div>`;
    on(el, '[data-add]', () => editHouse());
  }
  function screenHouses(el) {
    if (!S.customers.length) return emptyHouses(el);
    el.innerHTML = `<button class="btn" data-add>${t('addHouse')}</button><p class="note">${t('orderHint')}</p>
      <ol class="page">${S.customers.map((c, i) => `<li class="${c.active ? '' : 'faded'}"><span class="no">${i + 1}</span>
        <button class="who" data-id="${c.id}"><b>${esc(c.name)}</b><small>${esc(c.area)}</small>
        <small>${c.active ? c.plan.map((p) => `${t(p.shift)}: ${lit(p.qty)}${p.milk === 'mix' ? '' : ' ' + t(p.milk)}`).join(', ') : t('stop')}${C.isAway(c, today()) ? `, ${t('away')}` : ''}</small>
        ${c.active && lowText(Math.min(...c.plan.map((p) => p.rate))) ? `<small class="low">${lowText(Math.min(...c.plan.map((p) => p.rate)))}</small>` : ''}</button>
        <span class="move"><button class="iconbtn" data-move="${i},-1" aria-label="${t('moveUp')}" ${i ? '' : 'disabled'}>${icon('up')}</button>
        <button class="iconbtn" data-move="${i},1" aria-label="${t('moveDown')}" ${i < S.customers.length - 1 ? '' : 'disabled'}>${icon('down')}</button></span></li>`).join('')}</ol>`;
    on(el, '[data-add]', () => editHouse());
    on(el, '[data-id]', (b) => editHouse(house(b.dataset.id)));
    on(el, '[data-move]', (b) => {
      const [i, d] = b.dataset.move.split(',').map(Number), l = S.customers;
      [l[i], l[i + d]] = [l[i + d], l[i]]; save(); render();
    });
  }
  // Works for a home with its own account too: that account stays, only the connection to this rider ends.
  function removeHouse(c) {
    const due = accountOf(c, C.monthOf(today())).due, written = entriesOf(c.id).length || S.payments.some((p) => p.cid === c.id);
    openSheet(t('removeHouse'), esc(c.name), `<p>${t(written ? 'removeWarn' : 'removeEmpty')}</p>${houses.some((h) => h.house === c.id && h.home) ? `<p class="note">${t('removeJoined')}</p>` : ''}
      ${Math.abs(due) >= 0.5 ? lines([[t('due'), balance(due), 'strong']]) : ''}
      ${c.active && written ? `<button class="btn" data-pause>${t('keepRecord')}</button>` : ''}<button class="btn line danger" data-gone>${t('removeAll')}</button>`, (el) => {
      on(el, '[data-pause]', () => { sheet.close(); change(`${c.name}: ${t('stop')}`, () => { house(c.id).active = false; }); });
      on(el, '[data-gone]', () => {
        sheet.close();
        if (CL.ready && person) setLink(c.id, `gone|${Date.now()}|${linkState(c.id) || ''}`);
        change(`${c.name}: ${t('removed')}`, () => C.removeHouse(S, c.id));
      });
    }, () => editHouse(house(c.id)));
  }
  function editHouse(c) {
    const lastPlan = S.customers[S.customers.length - 1]?.plan[0];
    const x = c || { name: '', phone: '', area: '', freq: 'daily', startDate: today(), active: true, awayFrom: '', awayTo: '',
      plan: [{ milk: 'buffalo', shift: 'am', qty: 1, rate: lastPlan?.rate || 220 }] };
    const sel = (name, list, v) => `<select name="${name}" aria-label="${name}">${list.map((o) => `<option value="${o}" ${o === v ? 'selected' : ''}>${t(o)}</option>`).join('')}</select>`;
    const planRow = (p) => `<div class="plan">${sel('milk', C.MILKS, p.milk)}${sel('shift', C.SHIFTS, p.shift)}
      <label>${t('litres')}<input name="qty" type="number" ${decimal} value="${p.qty}"></label><label>${t('rate')}<input name="rate" type="number" ${decimal} value="${p.rate}"></label>
      <button type="button" class="iconbtn" data-rm aria-label="${t('delete')}">${icon('x')}</button></div>`;
    openSheet(t(c ? 'editHouse' : 'addHouse'), '', `<form>${field(t('name'), 'name', x.name, 'text', 'maxlength="60" autocomplete="off"')}
      ${field(t('area'), 'area', x.area, 'text', 'maxlength="80" autocomplete="off"')}${field(t('phone'), 'phone', x.phone, 'tel', 'maxlength="20" autocomplete="off"')}
      <h3>${t('usual')}</h3><div id="plans">${x.plan.map(planRow).join('')}</div><button type="button" class="textbtn" data-more>${icon('plus')}${t('addMilk')}</button>
      <p class="note danger" data-low></p>
      <div class="two"><label>${t('freq')}${sel('freq', ['daily', 'alternate'], x.freq)}</label>${dateField(t('startDate'), 'startDate', x.startDate, 'required')}</div>
      <h3>${t('awayTitle')}</h3><div class="two">${dateField(t('from'), 'awayFrom', x.awayFrom)}${dateField(t('to'), 'awayTo', x.awayTo)}</div>
      ${field(t('leaveAtForm'), 'dropNote', x.dropNote || '', 'text', 'maxlength="80" autocomplete="off"')}<p class="note">${t('leaveAtHint')}</p>
      ${c ? `<label class="check"><input type="checkbox" name="stopped" ${x.active ? '' : 'checked'}> ${t('stop')}</label>` : ''}
      <button class="btn">${t('save')}</button></form>${c ? `<button class="textbtn danger center" data-remove>${t('removeHouse')}</button>` : ''}`, (el) => {
      on(el, '[data-remove]', () => removeHouse(c));
      const form = $('form', el), plans = $('#plans', el);
      watchRates(form, $('[data-low]', el));
      plans.addEventListener('click', (e) => { const b = e.target.closest('[data-rm]'); if (b && plans.children.length > 1) b.parentNode.remove(); });
      on(el, '[data-more]', () => { if (plans.children.length < 6) plans.insertAdjacentHTML('beforeend', planRow({ milk: 'cow', shift: 'am', qty: 1, rate: x.plan[0].rate })); });
      form.onsubmit = (e) => {
        e.preventDefault();
        const name = f(form, 'name');
        if (!name.value.trim()) { toast(t('needName')); name.focus(); return; }
        const plan = new Map();                                  // same milk + shift twice: the later row wins
        for (const row of plans.children) {
          const g = (n) => $(`[name=${n}]`, row);
          const qty = positive(g('qty')), rate = qty && positive(g('rate'));
          if (!rate) return;
          const milk = g('milk').value, shift = g('shift').value, before = c && house(c.id)?.plan.find((p) => p.milk === milk && p.shift === shift);
          const since = before ? before.since : c ? today() : '';     // milk added to an old house starts today
          plan.set(shift + milk, { milk, shift, qty, rate, ...(since ? { since } : {}) });
        }
        const awayFrom = f(form, 'awayFrom').value, awayTo = f(form, 'awayTo').value;
        if (awayFrom && awayTo && awayTo < awayFrom) { toast(t('badDates')); return; }
        const rec = { id: x.id || uid(), name: name.value.trim(), area: f(form, 'area').value.trim(), phone: f(form, 'phone').value.trim(),
          plan: [...plan.values()], freq: f(form, 'freq').value, startDate: f(form, 'startDate').value, active: !f(form, 'stopped')?.checked, awayFrom, awayTo, dropNote: f(form, 'dropNote').value.trim() };
        sheet.close();
        change(t('saved'), () => { if (c) Object.assign(house(c.id), rec); else S.customers.push(rec); });
        if (!c && online() && navigator.onLine) shareHouse(rec, true);
      };
    });
  }

  /* ---------- farm ---------- */
  const farmDayOf = (k) => S.farm.days[k] || C.emptyDay();
  const farmSales = () => Object.entries(S.farm.days).flatMap(([date, d]) => d.sales.filter((s) => !s.own).map((s) => ({ ...s, date })));

  function screenMilking(el) {
    const day = farmDayOf(view.date);
    const box = (path, label, v) => `<input data-path="${path}" type="number" ${decimal} value="${v || ''}" placeholder="0" aria-label="${label}">`;
    el.innerHTML = `${dayStepper()}<section class="canbox" id="gauge"></section><div id="warn"></div>
      <table class="entry"><thead><tr><th></th><th>${t('am')}</th><th>${t('pm')}</th></tr></thead><tbody>
      ${C.ANIMALS.map((a) => `<tr><th>${t(a)}</th>${C.SHIFTS.map((s) => `<td>${box(`${s}.${a}`, `${t(a)} ${t(s)}`, day[s][a])}</td>`).join('')}</tr>`).join('')}</tbody></table>
      <h3>${t('soldTo')}</h3>${recordList(day.sales.map((s) => ({ id: s.id, label: s.own ? t('myRound') : esc(s.name), value: `${lit(s.qty)} ${money(s.qty * s.rate)}` }))) || `<p class="note">${t('noSales')}</p>`}
      ${linked() ? `<button class="btn" data-own>${t('toMyRound')}</button>` : ''}<button class="btn line" data-sale>${t('addSale')}</button>
      <h3>${t('notSold')}</h3><div class="three">${C.USES.map((u) => `<label>${t(u)}${box(u, t(u), day[u])}</label>`).join('')}</div>`;
    const gauge = () => {
      const s = C.farmDay(farmDayOf(view.date));
      $('#gauge', el).innerHTML = `${can(s.produced ? s.left / s.produced : 0)}<div>${lines([[t('produced'), lit(s.produced)], [t('sold'), lit(s.sold)], [t('used'), lit(s.used)], [t('left'), lit(s.left), s.left < 0 ? 'strong danger' : 'strong']])}</div>`;
      $('#warn', el).innerHTML = s.left < 0 ? `<p class="note danger">${t('overOut')}</p>` : '';
    };
    gauge(); wireSteppers(el);
    // Save on every keystroke and redraw only the gauge, so typing is never interrupted.
    on(el, '[data-path]', (i) => {
      const d = S.farm.days[view.date] ||= C.emptyDay(), [a, b] = i.dataset.path.split('.'), v = Math.max(0, Number(i.value) || 0);
      if (b) d[a][b] = v; else d[a] = v;
      save(); gauge();
    }, 'input');
    wireDelete(el, () => S.farm.days[view.date].sales);
    on(el, '[data-own]', () => ownMilk(view.date, view.shift));
    on(el, '[data-sale]', () => {
      const all = farmSales().sort((a, b) => a.date.localeCompare(b.date)), last = all[all.length - 1];
      openSheet(t('addSale'), niceDate(view.date), `<form>${nameField(t('buyer'), all.map((s) => s.name))}
        <div class="two">${numField(t('litres'), 'qty', '')}${numField(t('rate'), 'rate', last?.rate || '')}</div><p class="note danger" data-low></p><button class="btn">${t('save')}</button></form>`, (s) => (watchRates($('form', s), $('[data-low]', s)), on(s, 'form', (form, e) => {
        e.preventDefault();
        const name = nameOf(form), qty = name && positive(f(form, 'qty')), rate = qty && positive(f(form, 'rate'));
        if (!rate) return;
        sheet.close(); change(t('saved'), () => { (S.farm.days[view.date] ||= C.emptyDay()).sales.push({ id: uid(), name, qty, rate }); });
      }, 'submit')));
    });
  }

  function screenFarmMonth(el) {
    const dates = C.monthDates(view.month), days = dates.map((k) => ({ k, ...C.farmDay(S.farm.days[k]) })), rows = days.filter((r) => S.farm.days[r.k]);
    const max = Math.max(1, ...days.map((d) => d.produced)), cols = ['am', 'pm', 'sold', 'used', 'left'];
    el.innerHTML = `${monthStepper()}${rows.length ? `
      <h3>${t('perDay')}</h3><div class="bars" dir="ltr">${days.map((d) => `<div title="${niceDate(d.k)}: ${num(d.produced)}"><i style="height:${d.produced / max * 100}%"></i><small>${Number(d.k.slice(8)) % 5 ? '' : Number(d.k.slice(8))}</small></div>`).join('')}</div>
      <div class="grid" tabindex="0"><table class="wide"><thead><tr><th>${t('date')}</th>${cols.map((c) => `<th>${t(c)}</th>`).join('')}</tr></thead>
      <tbody>${rows.map((r) => `<tr><th><button data-go="${r.k}">${niceDate(r.k)}</button></th>${cols.map((c) => `<td class="${c === 'left' && r[c] < 0 ? 'no' : ''}">${num(r[c])}</td>`).join('')}</tr>`).join('')}</tbody>
      <tfoot><tr><th>${t('total')}</th>${cols.map((c) => `<td>${num(sum(rows, (r) => r[c]))}</td>`).join('')}</tr></tfoot></table></div>` : `<p class="empty">${t('noFarmMonth')}</p>`}`;
    wireSteppers(el);
    on(el, '[data-go]', (b) => { view.date = b.dataset.go; view.tab = 'milking'; render(); });
  }
  function screenFarmKhata(el) {
    const rows = nameAccounts(farmSales(), S.farm.paid);
    el.innerHTML = `${monthStepper()}<div class="headline"><span>${t('owesMe')}</span><strong>${money(sum(rows, (x) => Math.max(0, x.st.due)))}</strong></div>
      ${rows.length ? accountList(rows.map((x) => ({ attr: `data-buyer="${esc(x.name)}"`, name: x.name, sub: lit(x.st.litres), due: x.st.due }))) : `<p class="empty">${t('noSales')}</p>`}`;
    wireSteppers(el);
    on(el, '[data-buyer]', (b) => nameAccount(b.dataset.buyer, farmSales, () => S.farm.paid));
  }
  function screenCosts(el) {
    const days = C.monthDates(view.month).map((k) => C.farmDay(S.farm.days[k]));
    const income = sum(days, (d) => d.income), produced = sum(days, (d) => d.produced), costs = sum(inMonth(S.farm.costs), (c) => c.amount);
    const p = C.farmPrices(S, view.month, linked());
    el.innerHTML = `${monthStepper()}<div class="headline"><span>${t('costPerL')}</span><strong>${money(produced ? costs / produced : 0)}</strong></div>
      ${p.sell ? lines([[t('avgSell'), money(p.sell)], ...(p.cost ? [[t('margin'), money(p.margin), p.margin < 0 ? 'strong danger' : 'strong']] : [])]) : ''}
      ${lines([[t('sales'), money(income)], [t('costs'), money(-costs)], [t('leftOver'), money(income - costs), income < costs ? 'strong danger' : 'strong']])}
      <button class="btn" data-cost>${t('addCost')}</button>${costRows(S.farm.costs) || `<p class="empty">${t('noCosts')}</p>`}`;
    wireSteppers(el);
    on(el, '[data-cost]', () => costSheet(() => S.farm.costs, ['feed', 'fodder', 'medicine', 'labour', 'other']));
    wireDelete(el, () => S.farm.costs);
  }

  /* ---------- household ---------- */
  const markMine = (k, v) => change(`${niceDate(k)}: ${v ? (v.qty ? num(v.qty) + ' ' + t('L') : t('noMilk')) : t('deleted')}`,
    () => { if (v) S.me.entries[k] = v; else delete S.me.entries[k]; });
  function editMine(k) {
    const cur = S.me.entries[k], rider = S.me.bills[C.monthOf(k)]?.days[Number(k.slice(8))];
    openSheet(niceDate(k), esc(S.me.supplier), `${rider !== undefined ? `<p class="note ok">${t('riderWrote')}: ${rider ? lit(rider) : t('noMilk')}</p>` : ''}<div class="two"><button class="btn line danger" data-none>${t('noMilk')}</button>${cur ? `<button class="btn line" data-erase>${t('erase')}</button>` : ''}</div>
      ${qtyForm(cur?.qty || rider || S.me.qty, cur?.rate || S.me.rate)}`, (el) => {
      const set = (v) => { sheet.close(); markMine(k, v); };
      wireQty(el, set);
      on(el, '[data-none]', () => set({ qty: 0, rate: cur?.rate || S.me.rate }));
      on(el, '[data-erase]', () => set(null));
    });
  }
  function mySettings() {
    const m = S.me;
    openSheet(t('mySettings'), '', `<form>${field(t('supplier'), 'supplier', m.supplier, 'text', 'maxlength="60"')}
      <div class="two">${numField(t('litres'), 'qty', m.qty)}${numField(t('rate'), 'rate', m.rate)}</div>
      <div class="two"><label>${t('freq')}<select name="freq">${['daily', 'alternate'].map((o) => `<option value="${o}" ${o === m.freq ? 'selected' : ''}>${t(o)}</option>`).join('')}</select></label>
      ${dateField(t('startDate'), 'startDate', m.startDate, 'required')}</div><button class="btn">${t('save')}</button></form>`, (el) => on(el, 'form', (form, e) => {
      e.preventDefault();
      const qty = positive(f(form, 'qty')), rate = qty && positive(f(form, 'rate'));
      if (!rate) return;
      sheet.close();
      change(t('saved'), () => Object.assign(S.me, { supplier: f(form, 'supplier').value.trim(), qty, rate, freq: f(form, 'freq').value, startDate: f(form, 'startDate').value }));
    }, 'submit'));
  }
  const settingsLine = () => `<button class="textbtn" data-mine><span>${t('mySettings')}: ${lit(S.me.qty)}, ${money(S.me.rate)}, ${t(S.me.freq)}</span></button>`;

  // The home's days in the open month: its own marks, and the rider's where it wrote nothing.
  const myDays = () => C.homeDays(S.me.entries, S.me.bills[view.month]);
  // Today's milk is not a difference while the rider has yet to write it.
  const myDiffs = () => (S.me.bills[view.month] ? C.compareBill(myDays(), S.me.bills[view.month]).filter((d) => d.rider !== null || d.date !== today()) : []);
  const myStatement = () => C.statement(Object.entries(myDays()).map(([date, e]) => ({ date, ...e })), S.me.payments, view.month);
  function screenMyMonth(el) {
    const st = myStatement(), now = today(), days = myDays(), gaps = new Set(C.unmarkedDays(S.me, days, view.month, now));
    const bill = S.me.bills[view.month], diffs = myDiffs(), wrong = new Set(diffs.map((d) => d.date));
    const rider = joined.length ? S.me.bills[C.monthOf(now)]?.days[Number(now.slice(8))] : undefined;
    el.innerHTML = `${monthStepper()}<p class="note">${bill ? `${t('riderFills')} <span class="byrider">${t('greenRider')}</span> <span class="byme">${t('blueMe')}</span>` : t('tapDay')}</p>${calendar((k) => {
      const e = days[k];
      return e ? [`${e.qty ? 'yes' : 'no'} ${e.rider ? 'byrider' : ''} ${wrong.has(k) ? 'differ' : ''}`, e.qty ? num(e.qty) : '✕'] : gaps.has(k) && k < now ? ['gapday', '?'] : ['', ''];
    })}
      ${diffs.length ? `<button class="btn line danger" data-diffs>${t('differ')}: ${diffs.length}. ${t('check')}</button>` : ''}
      ${rider !== undefined ? `<p class="note ok">${t('riderToday')}: ${rider ? lit(rider) : t('noMilk')}</p>` : ''}
      ${lines([[t('daysMilk'), `<bdi dir="ltr">${st.days} / ${C.daysInMonth(view.month)}</bdi>`], [t('litres'), num(st.litres)], [t('thisMonth'), money(st.amount), 'strong']])}
      <button class="btn line" data-nothome>${t('notHome')}</button>${settingsLine()}`;
    wireSteppers(el);
    on(el, '[data-diffs]', () => { view.tab = 'bill'; render(); });
    // An empty day takes the usual milk in one tap. A day written by either side opens, to change it.
    on(el, '[data-day]', (b) => {
      const k = b.dataset.day;
      if (days[k]) editMine(k); else markMine(k, { qty: S.me.qty, rate: S.me.rate });
    });
    on(el, '[data-nothome]', tellAway);
    on(el, '[data-mine]', mySettings);
  }
  function screenMyBill(el) {
    const st = myStatement(), bill = S.me.bills[view.month];
    const diffs = myDiffs();
    const show = (v) => (v === null ? '–' : v === 0 ? t('noMilk') : lit(v));
    const ask = [t('askText'), niceMonth(view.month), ...diffs.map((d) => `${Number(d.date.slice(8))}: ${t('rider')} ${d.rider ?? '-'}, ${t('me')} ${d.mine ?? '-'}`)].join('\n');
    el.innerHTML = `${monthStepper()}
      <h3>${t('riderBill')}</h3>${!bill ? `<p class="note">${t(CL.ready ? 'joinHint' : 'noBill')}</p>` : `
        ${lines([[t('litres'), num(sum(Object.values(bill.days), (x) => x))], [t('previous'), money(bill.previous)], [t('paid'), money(bill.paid)], [t('due'), money(bill.due), 'strong']])}
        ${diffs.length ? `<p class="note danger">${t('differ')}: ${diffs.length}</p>
        <table class="diff"><thead><tr><th>${t('date')}</th><th>${t('rider')}</th><th>${t('me')}</th><th></th></tr></thead><tbody>${diffs.map((d) => `<tr><th>${niceDate(d.date)}</th><td>${show(d.rider)}</td><td>${show(d.mine)}</td>
          <td><button class="textbtn" data-use="${d.date}">${t('useRider')}</button></td></tr>`).join('')}</tbody></table>
        <a class="btn wa" target="_blank" rel="noopener" href="https://wa.me/?text=${encodeURIComponent(ask)}">${t('askRider')}</a>${joined.length && online() ? `<button class="btn line" data-differs>${t('tellDiffers')}</button>` : ''}` : `<p class="note ok">${t('agree')}</p>`}`}
      <h3>${t('myRecord')}</h3>${lines(bill ? billRows(st, view.month).slice(0, 5) : billRows(st, view.month))}${payRecords(S.me.payments)}${payForm(0)}`;
    wireSteppers(el);
    on(el, '[data-use]', (b) => markMine(b.dataset.use, { qty: bill.days[Number(b.dataset.use.slice(8))] || 0, rate: S.me.entries[b.dataset.use]?.rate || S.me.rate }));
    wirePay(el, () => S.me.payments, {});
    on(el, '[data-differs]', () => sendAsk('differs', diffs[0].date, diffs[diffs.length - 1].date, ask));
  }

  // A joining link from the rider. Signing up or logging in after it is enough; there is no code to type.
  let pendingJoin = null, joinAgain = false;
  function receiveJoin() {
    const code = location.hash.slice(3);
    setHash('');
    if (!CL.ready || !/^[a-z0-9]{6,12}$/i.test(code)) { toast(t('badCode')); return; }
    if (demo) logout();
    pendingJoin = code; joinAgain = false;
    if (!person) { openDoor('me'); return; }
    openSheet(t('joinAsk'), '', `<p>${t('joinWhat')}</p><button class="btn" data-join>${t('joinYes')}</button>`, (el) => on(el, '[data-join]', () => {
      sheet.close();
      if (online()) joinPending(); else sharingSheet(null, async () => { sheet.close(); await joinPending(); });
    }));
  }
  async function joinPending() {
    const code = pendingJoin, id = person.id;
    let ok;
    try { ok = await CL.join(id, code); } catch { if (!joinAgain) toast(t('noSignal')); joinAgain = true; return; }   // kept, and tried again later
    joinAgain = false;
    if (pendingJoin === code) pendingJoin = null;
    if (person?.id !== id) return;
    if (!ok) { toast(t('badCode')); return; }
    if (!person.roles.includes('me')) person = A.addRoles(id, ['me']);
    if (S.role !== 'me') switchTo('me');
    await cloudSync();
    if (person?.id === id) { render(); toast(t('joinedNote')); }
  }

  function receiveBill() {
    if (!location.hash.startsWith('#b=')) return;
    const bill = C.decodeBill(location.hash.slice(3));
    setHash('');
    if (!bill) { toast(t('badLink')); return; }
    openSheet(t('gotBill'), `${esc(bill.from)} ${niceMonth(bill.month)}`, `${lines([[t('litres'), num(sum(Object.values(bill.days), (x) => x))], [t('due'), money(bill.due), 'strong']])}
      <button class="btn" data-add>${t('addBill')}</button>`, (el) => on(el, '[data-add]', () => {
      sheet.close();
      if (person || demo) { takeBill(bill); return; }
      pendingBill = bill; openDoor('me');                  // opened right after they log in
    }));
  }
  let pendingBill = null;
  function takeBill(bill) {
    if (person && !person.roles.includes('me')) person = A.addRoles(person.id, ['me']);
    view.month = bill.month; view.tab = 'bill'; S.role = 'me'; if (person) A.remember(person.id, 'me');
    change(t('saved'), () => { S.me.bills[bill.month] = bill; if (!S.me.supplier) S.me.supplier = bill.from; });
  }

  /* ---------- not at home ---------- */
  const awayToday = () => S.customers.filter((c) => c.active && C.isAway(c, today()));
  const awayKey = () => 'dairytrio.awayseen.' + (person?.id || 'demo');
  const seenAway = () => { try { const s = JSON.parse(store.getItem(awayKey())); return s?.day === today() ? s.ids : []; } catch { return []; } };
  // The rider checks each house: still away, or back and to be served again.
  function checkAway(kept = new Set()) {
    const list = awayToday();
    if (!list.length) { sheet.close(); return; }
    store.setItem(awayKey(), JSON.stringify({ day: today(), ids: list.map((c) => c.id) }));
    openSheet(t('awayPop'), t('awayPopHint'), `<ul class="page plain">${list.map((c) => `<li class="awayrow">
        <span class="who"><b>${esc(c.name)}</b><small>${esc(c.area)}</small><small>${c.awayTo ? `${t('to')} ${niceDate(c.awayTo)}` : t('noEnd')}</small></span>
        <div class="two"><button class="btn line" data-still="${c.id}" aria-pressed="${kept.has(c.id)}">${kept.has(c.id) ? '✓ ' : ''}${t('stillAway')}</button>
        <button class="btn" data-returned="${c.id}">${t('cameBack')}</button></div></li>`).join('')}</ul>
      <button class="btn line" data-done>${t('done')}</button>`, (el) => {
      on(el, '[data-still]', (b) => { kept.add(b.dataset.still); checkAway(kept); });
      on(el, '[data-returned]', (b) => {
        const name = house(b.dataset.returned).name;
        change(`${name}: ${t('cameBack')}`, () => {
          const c = house(b.dataset.returned), yesterday = C.addDays(today(), -1);
          if (c.awayFrom > yesterday) Object.assign(c, { awayFrom: '', awayTo: '' });
          else c.awayTo = yesterday;
        }, () => checkAway(kept));
      });
      on(el, '[data-done]', () => sheet.close());
    });
  }
  // Pops up by itself once a day, and again if another house is marked away. Waits for the loading screen.
  let awayTimer;
  function autoAway() {
    clearTimeout(awayTimer);
    if (S.role !== 'delivery' || view.tab !== 'round' || sheet.open) return;
    if ($('#splash')) { awayTimer = setTimeout(autoAway, 400); return; }
    const seen = seenAway();
    if (awayToday().some((c) => !seen.includes(c.id))) checkAway();
  }
  // Home side: there is no server yet, so the message goes by WhatsApp and the rider marks the house.
  function tellAway() {
    let leave = false;                                       // the milk still comes, but to another place
    const message = (from, to, place) => `${leave ? `${t('dropMsg')} ${place}` : t('awayMsg')}\n${t('from')}: ${niceDate(from)}\n${t('to')}: ${niceDate(to)}`;
    const link = (from, to, place) => 'https://wa.me/?text=' + encodeURIComponent(message(from, to, place));
    openSheet(t('notHome'), t('notHomeHint'), `<form><div class="two">${dateField(t('from'), 'from', today())}${dateField(t('to'), 'to', today())}</div>
      ${seg('leave', ['noMilkThen', 'leaveIt'], 'noMilkThen')}
      <div data-place hidden>${field(t('leaveWhere'), 'place', '', 'text', 'maxlength="80" autocomplete="off"')}
      <div class="chips">${['atReception', 'atGuard', 'atNeighbour'].map((k) => `<button type="button" data-put="${k}">${t(k)}</button>`).join('')}</div></div></form>
      ${joined.length && online() ? `<button class="btn" data-send>${t('sendRider')}</button>` : ''}
      <a class="btn wa" target="_blank" rel="noopener" href="${link(today(), today())}">${t('tellRider')}</a>`, (el) => {
      const form = $('form', el), wa = $('a.wa', el);
      on(el, '[data-send]', () => {
        const from = f(form, 'from').value, to = f(form, 'to').value;
        if (!from || !to || to < from) { toast(t('badDates')); return; }
        const at = place.value.trim();
        if (leave && !at) { fail('needPlace', place); return; }
        if (leave) sendAsk('drop', from, to, at); else sendAsk('away', from, to, '');
      });
      const place = f(form, 'place');
      const update = () => {
        const from = f(form, 'from').value, to = f(form, 'to').value, ok = from && to && to >= from, at = place.value.trim();
        if (ok && (!leave || at)) wa.href = link(from, to, at); else wa.removeAttribute('href');
        if (from && to && !ok) toast(t('badDates'));
      };
      form.addEventListener('input', update);
      form.addEventListener('submit', (e) => e.preventDefault());
      wa.addEventListener('click', () => { if (leave && !place.value.trim()) fail('needPlace', place); });
      on(el, '[data-leave]', (b) => {
        leave = b.dataset.leave === 'leaveIt';
        el.querySelectorAll('[data-leave]').forEach((x) => x.setAttribute('aria-pressed', x === b));
        $('[data-place]', el).hidden = !leave; update();
      });
      on(el, '[data-put]', (b) => { place.value = t(b.dataset.put); update(); });
    });
  }

  /* ---------- privacy and deleting ---------- */
  function openPolicy(parent) {
    openSheet(t('privacy'), t('privacyDate'), POLICY.map(([head, body]) => `<h3>${t(head)}</h3><p>${t(body)}</p>`).join(''), null, parent);
  }
  function openFaq(parent) {
    openSheet(t('faq'), '', FAQ.map(([ask, answer]) => `<details class="faq"><summary>${t(ask)}</summary><p>${t(answer)}</p></details>`).join(''), null, parent);
  }
  // Removes this account and its register from this phone. It cannot be undone, so it needs the PIN.
  function deleteAccount() {
    openSheet(t('delAccount'), '', `<p>${t('delWarn')}</p><button class="btn line" data-backup>${t('backup')}</button>
      <form>${pinField(t('curPin'), 'cur')}<button class="btn danger line">${t('delForever')}</button></form>`, (el) => {
      on(el, '[data-backup]', backup);
      on(el, 'form', async (form, e) => {
        e.preventDefault();
        const pin = f(form, 'cur').value;
        if (!await checkPin(A.get(person.id), f(form, 'cur'))) return;
        // Online first: if that fails, nothing is removed, so no copy is left behind unnoticed.
        // A phone that is not signed in online signs in with this PIN, so the online backup goes too.
        if (CL.ready) {
          try {
            if (!CL.session(person.id)) { try { CL.keep(person.id, await CL.signin(person.phone, pin)); } catch (err) { if (err.status !== 400) throw err; } }
            if (CL.session(person.id)) await CL.deleteMe(person.id);
          } catch { toast(t('noSignal')); return; }
        }
        A.remove(person.id);
        sheet.close(); logout(); toast(t('delDone'));
      }, 'submit');
    }, openMenu);
  }

  /* ---------- online sharing ---------- */
  // The rider's phone stays the register. Online only holds a copy for each shared house,
  // and anything a home sends is a request that the rider accepts or refuses.
  const CL = createCloud(window.DAIRY_CONFIG, store);
  const online = () => CL.ready && !demo && !!person && !!CL.session(person.id);
  // Signing up or logging in also signs in online, with the PIN just typed, so there is nothing to turn on.
  // With no signal the PIN is held in memory only, never saved, and tried again while the app stays open.
  let waiting = null, connecting = false;
  function goOnline(pin) { if (CL.ready && person) { waiting = { id: person.id, phone: person.phone, pin }; return tryOnline(); } }
  async function tryOnline() {
    if (joinAgain && pendingJoin && !waiting && online()) { await joinPending(); return; }
    if (!waiting || connecting) return;
    const w = waiting;
    connecting = true;
    let bad = null;
    try { await CL.connect(w.id, w.phone, w.pin); } catch (e) { bad = e; }
    connecting = false;
    if (waiting !== w) { tryOnline(); return; }              // someone else logged in meanwhile
    if (!bad || bad.wrongPin || bad.setup) waiting = null;
    if (person?.id !== w.id) return;
    showBanner();
    if (bad?.wrongPin) { oldPin(w.pin); return; }
    if (bad) { if (pendingJoin) toast(t(bad.wrongPin ? 'onlineWrongPin' : bad.setup ? 'onlineSetup' : 'noSignal')); return; }
    await backupOnline();                                   // records from an older phone come back first
    if (person?.id !== w.id) return;
    if (pendingJoin) await joinPending(); else await cloudSync();
    if (person?.id === w.id) await firstCode(w);
  }
  // The number is already online with another PIN, usually from an older phone. The old PIN proves it is the same
  // person; the online PIN then becomes the new one.
  function oldPin(pin, parent) {
    if (sheet.open && !parent) return;                       // the bar under the title still says it is not saved online
    const p = person;
    openSheet(t('oldPinTitle'), `<bdi>+${esc(p.phone)}</bdi>`, `<p>${t('oldPinWhy')}</p><form>${pinField(t('oldPin'), 'cur')}<button class="btn">${t('bringBack')}</button></form><p class="note">${t('oldPinLost')}</p><button class="textbtn" data-forgot>${t('forgotPin')}</button>`, (el) => { on(el, '[data-forgot]', () => forgotPin(S.role)); on(el, 'form', async (form, e) => {
      e.preventDefault();
      const b = $('.btn', form); b.disabled = true;
      try {
        CL.keep(p.id, await CL.signin(p.phone, f(form, 'cur').value));
        if (person?.id !== p.id) return;
        sheet.close(); toast(t('sharingOn'));
        try { await CL.setPin(p.id, pin); } catch { toast(t('onlinePinOld')); }
        await backupOnline(); showBanner(); if (pendingJoin) await joinPending(); else await cloudSync();
      } catch (err) { if (err.status === 400) fail('wrongPin', f(form, 'cur')); else toast(t('noSignal')); }
      finally { b.disabled = false; }
    }, 'submit'); }, parent);
  }

  /* ---------- automatic backup ---------- */
  // While signed in online, the whole register is saved there by itself: soon after the first change of the day,
  // then at most every 15 minutes, and when the app is put away. One copy is kept for each day.
  const EVERY = 15 * 60000;
  const bkKey = (id) => 'dairytrio.backup.' + id;
  // device: this phone's name for its copies. at, day, hash: the last copy sent. checked: an older phone's copy was
  // looked for. shown, told: the person has seen, and closed, the notice that this happens.
  function bk(id, set) {
    let s = null;
    try { s = JSON.parse(store.getItem(bkKey(id))); } catch { /* starts again */ }
    if (!s?.device) s = { device: uid() };
    if (set) store.setItem(bkKey(id), JSON.stringify(Object.assign(s, set)));
    return s;
  }
  const hashOf = (text) => { let h = 5381; for (let i = 0; i < text.length; i++) h = (h * 33 ^ text.charCodeAt(i)) | 0; return h + '.' + text.length; };
  let backing = false;
  async function backupOnline(now) {
    if (!online() || backing) return false;
    const id = person.id, same = () => person?.id === id;
    if (!bk(id).shown) return false;                         // told first, saved after
    backing = true;
    try {
      // An account made before numbers were hidden: asking for its code once converts it.
      if (!bk(id).hidden && await CL.loginId(person.phone) !== person.phone) bk(id, { hidden: true });
      if (!same()) return false;
      if (!bk(id).checked) {
        const row = await CL.backup(id), old = row && row.device !== bk(id).device && C.openBackup(row.data);
        if (!same()) return false;
        if (old && C.hasRecords(S)) { if (!sheet.open) askOld(old, row); return false; }
        bk(id, { checked: true });
        if (old) { takeBackup(old); save(); if (!sheet.open) render(); toast(t('recordsBack')); }
      }
      if (!C.hasRecords(S)) return false;
      const data = C.packBackup(person, links(), S), hash = hashOf(JSON.stringify(data)), last = bk(id), day = today();
      if (last.day === day && (last.hash === hash || (!now && Date.now() - last.at < EVERY))) return true;
      await CL.saveBackup(id, last.device, day, data);
      bk(id, { at: Date.now(), day, hash });
      if (same()) showBanner();
      return true;
    } catch { return false; } finally { backing = false; }
  }
  // Puts a copy in place of the open register, or adds it to what is already written here.
  function takeBackup(old, add) {
    const { role, lang, name, farm } = S;
    S = Object.assign(add ? C.merge(C.blank(), S, old.register) : old.register, { role, lang });
    S.name ||= name; S.farm.name ||= farm.name;
    store.setItem(linksKey(), JSON.stringify({ ...old.links, ...links() }));
    if (old.roles.length) person = A.addRoles(person.id, old.roles);
  }
  const savedAt = (row) => new Date(row.updated_at || row.at).toLocaleString(S.lang === 'ur' ? 'ur-PK' : 'en-GB', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
  // Both this phone and an older one have records. Only the person knows whether they belong together.
  function askOld(old, row) {
    const id = person.id;
    openSheet(t('foundOld'), `<bdi>${savedAt(row)}</bdi>`, `<p>${t('foundOldWhat')}</p>${lines([[t('houses'), num(old.register.customers.length)]])}
      <button class="btn" data-add>${t('addThem')}</button><button class="btn line" data-skip>${t('notNow')}</button>`, (el) => {
      const done = () => { bk(id, { checked: true }); sheet.close(); };
      on(el, '[data-add]', () => { done(); change(t('recordsBack'), () => takeBackup(old, true)); });
      on(el, '[data-skip]', () => { done(); syncSoon(); });
    });
  }
  // The copies kept online, newest first.
  async function onlineCopies() {
    const id = person.id;
    let rows;
    try { rows = await CL.backups(id); } catch { toast(t('noSignal')); return; }
    if (person?.id !== id) return;
    const mine = bk(id).device;
    openSheet(t('onlineCopies'), t('onlineCopiesHint'), `<button class="btn" data-now>${t('saveNow')}</button>
      ${rows.length ? `<ul class="page plain">${rows.map((r, i) => `<li class="awayrow"><span class="who"><b><bdi>${savedAt(r)}</bdi></b><small>${t(r.device === mine ? 'thisPhone' : 'otherPhone')}</small></span><button class="btn line" data-copy="${i}">${t('useCopy')}</button></li>`).join('')}</ul>` : `<p class="empty">${t('noCopies')}</p>`}`, (el) => {
      on(el, '[data-now]', async (b) => {
        b.disabled = true;
        const ok = await backupOnline(true);
        if (person?.id !== id || !sheet.open || !b.isConnected) return;
        if (ok) await onlineCopies(); else b.disabled = false;
        toast(t(ok ? 'savedOnline' : C.hasRecords(S) ? 'noSignal' : 'noCopies'));
      });
      on(el, '[data-copy]', async (b) => {
        b.disabled = true;
        let old = null;
        try { old = C.openBackup((await CL.backup(id, rows[b.dataset.copy]))?.data); } catch { /* reported below */ }
        if (person?.id !== id) return;
        if (!old) { b.disabled = false; toast(t('noSignal')); return; }
        sheet.close(); change(t('restored'), () => { takeBackup(old); view.tab = null; });
      });
    }, openMenu);
  }

  // Each home's link: 'ready' is made but not sent, so nothing about that home goes online yet; 'off' was stopped by the rider.
  const linksKey = () => 'dairytrio.links.' + person.id;
  const links = () => { try { return JSON.parse(store.getItem(linksKey())) || {}; } catch { return {}; } };
  const linkState = (cid) => links()[cid];
  function setLink(cid, state) { const l = links(); if (state) l[cid] = state; else delete l[cid]; store.setItem(linksKey(), JSON.stringify(l)); }
  function linkSent(cid) { setLink(cid, null); syncSoon(); }
  const joinUrl = (h) => `${location.origin}${location.pathname}#j=${h.code}`;
  async function linkFor(c) {
    const id = person.id;
    const find = () => houses.find((h) => h.house === c.id);
    if (!find()) { const mine = await CL.myHouses(id); if (person?.id === id) houses = mine; }   // a house shared earlier keeps its link
    const known = find();
    if (known) return known;
    if (person?.id !== id) throw new Error('changed');
    setLink(c.id, 'ready');
    const made = await CL.share(id, c.id);
    if (!houses.some((h) => h.house === c.id)) houses.push(made);
    return made;
  }
  let asks = [], houses = [], joined = [], sentAt = 0, syncFailed = false, syncing = false, again = false, syncTimer;
  const sent = new Map();                                   // what each home already has
  const syncSoon = () => { clearTimeout(syncTimer); syncTimer = setTimeout(() => { cloudSync(); backupOnline(); }, 1500); };
  async function cloudSync() {
    if (!online()) return;
    if (syncing) { again = true; return; }
    syncing = true;
    const id = person.id, same = () => person?.id === id;
    const seenNow = () => JSON.stringify([asks, joined.map((j) => j.id), S.me.bills]);
    const was = seenNow();
    try {
      let mine = await CL.myHouses(id);
      for (const h of mine) {
        if (!same()) return;
        // A removed house is disconnected a little later, so Undo can still bring it back whole.
        const [state, at, before] = (linkState(h.house) || '').split('|');
        if (state === 'gone') {
          if (house(h.house)) setLink(h.house, before);
          else if (Date.now() - at > 10000) { await CL.unshare(id, h.id); sent.delete(h.id); mine = mine.filter((x) => x !== h); setLink(h.house, null); continue; } else continue;
        }
        if (!h.home && linkState(h.house)) continue;         // link not sent yet
        const book = C.houseBook(S, h.house, C.monthOf(today()));
        const text = JSON.stringify(book);
        if (book && sent.get(h.id) !== text) { await CL.send(id, h.id, book); sent.set(h.id, text); }
      }
      const waiting = mine.length ? await CL.asks(id) : [];
      const books = await CL.books(id);
      if (!same()) return;
      houses = mine; asks = waiting; joined = books;
      // Oldest first, so the most recently sent copy wins.
      let changed = false;
      for (const row of [...books].reverse()) {
        for (const raw of row.book?.months || []) {
          const bill = C.cleanBill(raw);
          if (bill && JSON.stringify(S.me.bills[bill.month]) !== JSON.stringify(bill)) { S.me.bills[bill.month] = bill; S.me.supplier ||= bill.from; changed = true; }
        }
      }
      if (changed) save();
      sentAt = Date.now(); syncFailed = false;
      markJoined();
    } catch { syncFailed = true; }
    finally {
      syncing = false;
      const typing = /INPUT|SELECT|TEXTAREA/.test(document.activeElement?.tagName);
      if (same() && was !== seenNow() && !sheet.open && !typing) render();
      if (again) { again = false; syncSoon(); }
    }
  }
  addEventListener('online', () => { tryOnline(); syncSoon(); });
  document.addEventListener('visibilitychange', () => { if (document.hidden) backupOnline(true); else syncSoon(); });
  setInterval(() => { if (!document.hidden) { tryOnline(); cloudSync(); backupOnline(); } }, 60000);

  // Notifications for a home. iPhones offer them only to an app added to the Home Screen.
  const PUSH = 'dairytrio.push';
  const canPush = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
  const pushOn = () => canPush() && store.getItem(PUSH) === person?.id && Notification.permission === 'granted';
  async function subscription() { return (await navigator.serviceWorker.getRegistration())?.pushManager.getSubscription(); }
  async function startPush() {
    // Ask first: phones only allow the question straight from a tap.
    if (await Notification.requestPermission() !== 'granted') { toast(t('notifyBlocked')); return false; }
    const key = await CL.pushKey(), reg = await navigator.serviceWorker.ready;
    const bytes = Uint8Array.from(atob(key.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
    const sub = await reg.pushManager.getSubscription() || await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes });
    await CL.savePush(person.id, sub.toJSON(), S.lang, unit);
    store.setItem(PUSH, person.id);
    return true;
  }
  async function stopPush(id) {
    if (!canPush() || store.getItem(PUSH) !== id) return;
    store.removeItem(PUSH);
    const sub = await subscription();
    if (sub) await CL.dropPush(id, sub.endpoint);
  }
  const notifyBlock = () => (!roles().includes('me') || !joined.length ? ''
    : !canPush() ? `<p class="note">${t('notifyInstall')}</p>`
      : pushOn() ? `<p class="note ok">${t('notifyOn')}</p><button class="btn line" data-notify="off">${t('notifyStop')}</button>`
        : `<button class="btn" data-notify="on">${t('notifyStart')}</button>`);

  // Shows on an open account that its home has joined. The sheet is not redrawn, so a payment
  // being typed in it is left alone.
  function markJoined() {
    const b = $('[data-share]', sheet);
    if (!b) return;
    const joinedUp = houses.some((h) => h.house === b.dataset.share && h.home);
    b.classList.toggle('okc', joinedUp);
    b.innerHTML = joinedUp ? `${icon('check')} ${t('homeOn')}` : t('shareHome');
  }

  // Turning it on is a choice, made with the PIN, after reading what goes online.
  // "then" is where the person was heading, such as a home's code, so turning on leads straight to it.
  function sharingSheet(parent, then) {
    if (!online()) {
      openSheet(t('sharing'), '', `<p>${t('sharingWhat')}</p><button class="textbtn" data-privacy>${t('privacy')}</button>
        <form>${pinField(t('curPin'), 'cur')}<button class="btn">${t('turnOn')}</button></form>`, (el) => {
        on(el, '[data-privacy]', () => openPolicy(() => sharingSheet(parent)));
        on(el, 'form', async (form, e) => {
          e.preventDefault();
          const b = $('.btn', form), p = A.get(person.id), typed = f(form, 'cur').value;
          b.disabled = true; b.textContent = t('connecting');   // checking the PIN and signing in take a moment
          try {
            if (!await checkPin(p, f(form, 'cur'))) return;
            await CL.connect(p.id, p.phone, typed);
            bk(p.id, { shown: true, told: true });            // this sheet has just said what goes online
            if (then) { render(); await then(); return; }
            // A home waits for its rider's copy. A rider's upload can carry on behind the screen.
            if (roles().includes('me')) await cloudSync(); else syncSoon();
            render(); sharingSheet(parent); toast(t('sharingOn'));
          } catch (err) { if (err.wrongPin) { oldPin(typed, () => sharingSheet(parent)); return; } toast(t(err.wrongPin ? 'onlineWrongPin' : err.setup ? 'onlineSetup' : 'noSignal')); }
          finally { b.disabled = false; b.textContent = t('turnOn'); }
        }, 'submit');
      }, parent);
      return;
    }
    const at = sentAt ? new Intl.DateTimeFormat(S.lang === 'ur' ? 'ur-PK' : 'en-GB', { hour: 'numeric', minute: '2-digit' }).format(sentAt) : '';
    openSheet(t('sharing'), t('sharingOn'), `<p class="note ${syncFailed ? 'danger' : 'ok'}">${syncFailed ? t('notSent') : at ? `${t('lastSent')}: <bdi>${at}</bdi>` : t('sharingOn')}</p>
      ${roles().includes('delivery') ? `<p>${t('shareHow')}</p>` : ''}
      ${roles().includes('me') ? `<h3>${t('joinTitle')}</h3>${joined.length ? `<p class="note ok">${t('joinedNote')}</p>` : ''}<form>${field(t('riderCode'), 'code', '', 'text', 'maxlength="12" autocapitalize="characters" autocomplete="off" dir="ltr"')}<button class="btn">${t('join')}</button></form>` : ''}
      ${notifyBlock()}<button class="btn line" data-sync>${t('sendNow')}</button>`, (el) => {
      on(el, '[data-notify]', async (b) => {
        b.disabled = true;
        try {
          if (b.dataset.notify === 'off') await stopPush(person.id); else if (!await startPush()) return;
          sharingSheet(parent);
        } catch (err) { toast(`${t('notifyFail')} (${err.message})`); }   // the reason, so a tester can pass it on
        finally { b.disabled = false; }
      });
      on(el, '[data-sync]', async () => { await cloudSync(); sharingSheet(parent); });
      on(el, 'form', async (form, e) => {
        e.preventDefault();
        const code = f(form, 'code').value.trim();
        if (!code) return;
        try {
          if (!await CL.join(person.id, code)) { toast(t('badCode')); return; }
          await cloudSync(); render(); sharingSheet(parent); toast(t('joinedNote'));
        } catch { toast(t('noSignal')); }
      }, 'submit');
    }, parent);
  }
  // Rider: the code that lets one home see its own account.
  // "offer" is the gentle version shown after adding a house: it never interrupts or complains.
  async function shareHouse(c, offer) {
    const back = offer ? null : () => houseAccount(c);
    if (!online()) { sharingSheet(back, () => shareHouse(c)); return; }
    let h;
    try { h = await linkFor(c); } catch { if (!offer) toast(t('noSignal')); return; }
    if (offer && (sheet.open || !house(c.id))) return;
    const message = `${c.name}\n${t('linkMsg')}\n${joinUrl(h)}`;
    openSheet(t('shareHome'), esc(c.name), `${h.home ? `<p class="note ok">${t('homeJoined')}</p>` : `<p>${t('linkHow')}</p>
      <a class="btn wa" target="_blank" rel="noopener" href="https://wa.me/${C.waNumber(c.phone)}?text=${encodeURIComponent(message)}">${t('sendLink')}</a>`}
      ${offer ? `<button class="btn line" data-later>${t('later')}</button>` : `${h.home ? '' : `<p class="note">${t('orCode')} <b dir="ltr">${esc(h.code)}</b></p>`}<button class="btn line danger" data-stop>${t('stopShare')}</button>`}`, (el) => {
      on(el, 'a.wa', () => { linkSent(c.id); if (offer) sheet.close(); });
      on(el, '[data-later]', () => sheet.close());
      on(el, '[data-stop]', async () => {
        try { await CL.unshare(person.id, h.id); sent.delete(h.id); houses = houses.filter((x) => x.id !== h.id); setLink(c.id, 'off'); back(); toast(t('saved')); }
        catch { toast(t('noSignal')); }
      });
    }, back);
  }
  // Rider: what homes have asked. Nothing changes until a button here is pressed.
  function checkAsks() {
    if (!asks.length) { sheet.close(); return; }
    const who = (r) => S.customers.find((c) => c.id === r.house);
    openSheet(t('asksTitle'), t('asksHint'), `<ul class="page plain">${asks.map((r) => `<li class="awayrow">
        <span class="who"><b>${esc(who(r)?.name || '?')}</b><small>${t({ away: 'awayAsk', drop: 'dropAsk' }[r.kind] || 'differsTitle')}: ${niceDate(r.from_date)}${r.to_date !== r.from_date ? ` – ${niceDate(r.to_date)}` : ''}</small>${r.kind === 'differs' ? `<small class="pre">${esc(r.note)}</small>` : r.kind === 'drop' ? `<small class="drop">${t('leaveAt')}: <bdi>${esc(r.note)}</bdi></small>` : ''}</span>
        ${r.kind === 'differs' && who(r) ? `<button class="btn line" data-open="${r.id}">${t('openDay')}</button>` : ''}
        <div class="two"><button class="btn line" data-no="${r.id}">${t('refuse')}</button><button class="btn" data-ok="${r.id}">${t(r.kind === 'differs' ? 'done' : 'accept')}</button></div></li>`).join('')}</ul>`, (el) => {
      const reply = async (rid, status, then) => {
        try { await CL.answer(person.id, rid, status); } catch { toast(t('noSignal')); return; }
        const r = asks.find((x) => x.id === rid);
        asks = asks.filter((x) => x.id !== rid);
        render(); checkAsks(); then?.(r);
      };
      on(el, '[data-no]', (b) => reply(b.dataset.no, 'rejected'));
      on(el, '[data-ok]', (b) => reply(b.dataset.ok, 'done', (r) => {
        const c = r.kind !== 'differs' && who(r), dropNote = r.kind === 'drop' ? r.note.trim().slice(0, 80) : '';
        if (c) change(`${c.name}: ${dropNote || t('away')}`, () => Object.assign(house(c.id), { awayFrom: r.from_date, awayTo: r.to_date, dropNote }), checkAsks);
      }));
      on(el, '[data-open]', (b) => {
        const r = asks.find((x) => x.id === b.dataset.open), c = who(r);
        const e = entriesOf(c.id).find((x) => x.date === r.from_date) || c.plan[0];
        editDelivery(c, r.from_date, e.shift, e.milk);
      });
    });
  }
  // Home: send a request to the rider.
  async function sendAsk(kind, from, to, note) {
    try { await CL.ask(person.id, joined[0].id, kind, from, to, note); sheet.close(); toast(t('askSent')); }
    catch (err) { toast(t(err.status === 400 || err.status === 404 ? 'onlineSetup' : 'noSignal')); }
  }

  /* ---------- menu ---------- */
  function download(name, blob) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = name; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  function openMenu() {
    // Someone buying milk at home is not offered a farm or a round.
    const adds = demo || S.role === 'me' ? [] : ['farm', 'delivery', 'me'].filter((r) => !roles().includes(r));
    openSheet(esc(person?.name || t('menu')), person ? `<bdi>+${esc(person.phone)}</bdi>` : '', `${S.role === 'delivery' ? `<form>${field(t('myName'), 'myname', S.name, 'text', 'maxlength="60"')}<button class="btn line">${t('save')}</button></form>
        <button class="btn line" data-rate>${t('bulkRate')}</button>` : ''}
      ${adds.map((r) => `<button class="btn line" data-addrole="${r}">${t(DOORS[r].add)}</button>`).join('')}
      <h3>${t('showIn')}</h3>${seg('unit', ['unitL', 'unitKg'], unit === 'kg' ? 'unitKg' : 'unitL')}
      <h3>${t('backup')}</h3><p class="note ${online() && bk(person.id).at ? 'ok' : ''}">${!online() ? t('backupHint') : bk(person.id).at ? `${t('savedOnline')}: <bdi>${savedAt(bk(person.id))}</bdi>` : t('willSave')}</p>${online() ? `<button class="btn line" data-copies>${t('onlineCopies')}</button>` : ''}<div class="two"><button class="btn line" data-backup>${t('backup')}</button>
      <label class="btn line">${t('restore')}<input type="file" accept=".json,application/json" hidden></label></div>
      ${CL.ready && person ? `<button class="btn line" data-sharing>${t('sharing')}</button>` : ''}
      <div class="links"><button data-faq>${t('faq')}</button><button data-privacy>${t('privacy')}</button></div>
      ${person ? `<button class="btn line" data-pin>${t('changePin')}</button>${online() ? `<button class="btn line" data-code>${t('recCode')}</button>` : ''}<button class="btn line danger" data-out>${t('logout')}</button>
      <button class="textbtn danger" data-delete>${t('delAccount')}</button>` : ''}`, (el) => {
      on(el, 'form', (form, e) => { e.preventDefault(); sheet.close(); change(t('saved'), () => { S.name = f(form, 'myname').value.trim(); }); }, 'submit');
      on(el, '[data-unit]', (b) => { unit = b.dataset.unit === 'unitKg' ? 'kg' : 'litre'; store.setItem('dairytrio.unit', unit); render(); openMenu(); });
      on(el, '[data-faq]', () => openFaq(openMenu));
      on(el, '[data-privacy]', () => openPolicy(openMenu));
      on(el, '[data-delete]', deleteAccount);
      on(el, '[data-sharing]', () => sharingSheet(openMenu));
      on(el, '[data-copies]', onlineCopies);
      on(el, '[data-rate]', () => bulkRate('buffalo', openMenu));
      on(el, '[data-addrole]', (b) => offerRole(b.dataset.addrole, openMenu));
      on(el, '[data-pin]', () => changePin());
      on(el, '[data-code]', () => askCode(openMenu));
      on(el, '[data-out]', () => { sheet.close(); logout(); });
      on(el, '[data-backup]', () => { sheet.close(); backup(); });
      on(el, 'input[type=file]', async (i) => {
        let data = null;
        try { data = C.normalise(JSON.parse(await i.files[0].text())); } catch { /* reported below */ }
        if (!data) { toast(t('badFile')); return; }
        sheet.close(); change(t('restored'), () => { const { role, lang } = S; S = Object.assign(data, { role, lang }); view.tab = null; });
      }, 'change');
    });
  }
  function backup() {
    S.lastBackup = today(); save();
    download(`dairy-trio-backup-${today()}.json`, new Blob([JSON.stringify(S)], { type: 'application/json' }));
    render();
  }
  // The reminder sits under the top bar. "Later" hides it until tomorrow.
  const laterKey = () => 'dairytrio.later.' + person.id;
  function showBanner() {
    const el = $('#banner');
    if (demo) {
      el.innerHTML = `<span>${t('demoOn')}</span><button>${t('demoOff')}</button>`;
      $('button', el).onclick = leaveDemo;
      return;
    }
    const open = person && ROLES[S.role] && !window.PREVIEW, mine = open && bk(person.id);
    if (open && online() && !mine.told) {
      el.innerHTML = `<span>${t('autoNews')}</span><span class="acts"><button data-privacy>${t('privacy')}</button><button data-ok>${t('done')}</button></span>`;
      $('[data-privacy]', el).onclick = () => openPolicy();
      $('[data-ok]', el).onclick = () => { bk(person.id, { shown: true, told: true }); showBanner(); syncSoon(); };
      if (!mine.shown && !$('#splash')) { bk(person.id, { shown: true }); syncSoon(); }
      return;
    }
    const ask = open && store.getItem(laterKey()) !== today();
    if (ask && online() && !mine.code) {
      el.innerHTML = `<span>${t('codeNews')}</span><span class="acts"><button data-now>${t('getCode')}</button><button data-later>${t('later')}</button></span>`;
      $('[data-now]', el).onclick = () => askCode();
      $('[data-later]', el).onclick = () => { store.setItem(laterKey(), today()); showBanner(); };
      return;
    }
    const off = ask && CL.ready && !online() && !waiting && (CL.signedOut(person.id) || C.hasRecords(S));
    const due = ask && !off && C.backupDue(S, today(), online() ? mine.day : '');
    if (off) {
      el.innerHTML = `<span>${t(CL.signedOut(person.id) ? 'signedOut' : 'notOnline')}</span><span class="acts"><button data-now>${t('turnOn')}</button><button data-later>${t('later')}</button></span>`;
      $('[data-now]', el).onclick = () => sharingSheet();
      $('[data-later]', el).onclick = () => { store.setItem(laterKey(), today()); showBanner(); };
      return;
    }
    el.innerHTML = due ? `<span>${due.never ? t('backupNever') : t('backupOld').replace('{n}', `<bdi>${due.days}</bdi>`)}</span>
      <span class="acts"><button data-now>${t('backupNow')}</button><button data-later>${t('later')}</button></span>` : '';
    if (!due) return;
    $('[data-now]', el).onclick = backup;
    $('[data-later]', el).onclick = () => { store.setItem(laterKey(), today()); showBanner(); };
  }
  function bulkRate(milk, parent) {
    const lines2 = S.customers.flatMap((c) => c.plan).filter((p) => p.milk === milk);
    openSheet(t('bulkRate'), t('bulkHint'), `${seg('milk', C.MILKS, milk)}<form>${numField(t('rate'), 'rate', lines2[0]?.rate || '')}<button class="btn">${t('save')} (${lines2.length})</button></form>`, (el) => {
      on(el, '[data-milk]', (b) => bulkRate(b.dataset.milk, parent));
      on(el, 'form', (form, e) => {
        e.preventDefault();
        const rate = positive(f(form, 'rate'));
        if (rate) { sheet.close(); change(t('saved'), () => S.customers.forEach((c) => c.plan.forEach((p) => { if (p.milk === milk) p.rate = rate; }))); }
      }, 'submit');
    }, parent);
  }

  /* ---------- shell ---------- */
  const ROLES = {
    delivery: [['round', screenRound], ['register', screenRegister], ['khata', screenKhata], ['houses', screenHouses]],
    farm: [['milking', screenMilking], ['month', screenFarmMonth], ['khata', screenFarmKhata], ['costs', screenCosts]],
    both: [['business', screenBoth]],
    me: [['month', screenMyMonth], ['bill', screenMyBill]],
  };
  /* ---------- three doors: each kind of user has their own login page ---------- */
  const DOORS = {
    farm: { hash: 'farm', title: 'farmDoor', hint: 'farmDoorHint', card: 'roleFarm', icon: 'milking', sw: 'swFarm', add: 'addFarm', also: 'delivery', alsoText: 'alsoRide', nameLabel: 'yourName' },
    delivery: { hash: 'rider', title: 'riderDoor', hint: 'riderDoorHint', card: 'roleDelivery', icon: 'round', sw: 'swRider', add: 'addRider', also: 'farm', alsoText: 'alsoFarm', nameLabel: 'nameOnBill' },
    me: { hash: 'home', title: 'homeDoor', hint: 'homeDoorHint', card: 'roleMe', icon: 'houses', sw: 'swHome', add: 'addHome', nameLabel: 'yourName' },
  };
  const setHash = (h) => history.replaceState(history.state, '', location.pathname + location.search + (h ? '#' + h : ''));
  function openDoor(role) {
    view.door = role; view.mode = null; setHash(''); render(); setHash(role ? DOORS[role].hash : ''); scrollTo(0, 0);
  }
  function chooseDoor(el) {
    el.innerHTML = `<div class="cover brand">${LOGO}<div><h2>Dairy Trio</h2><p>${t('who')}</p></div></div><ul class="page plain roles">${['delivery', 'farm', 'me']
      .map((r) => `<li data-role="${r}"><button class="who" data-r="${r}">${icon(DOORS[r].icon)}<span><b>${t(DOORS[r].card)}</b><small>${t(DOORS[r].card + 'Hint')}</small></span></button></li>`).join('')}</ul>
      <button class="textbtn center" data-demo>${t('tryDemo')}</button><button class="textbtn center" data-faq>${t('faq')}</button>`;
    on(el, '[data-r]', (b) => openDoor(b.dataset.r));
    on(el, '[data-demo]', startDemo);
    on(el, '[data-faq]', () => openFaq());
  }

  const pinField = (label, name) => field(label, name, '', 'password', 'inputmode="numeric" pattern="[0-9]*" maxlength="6" autocomplete="off" class="pin"');
  const phoneField = (value = '') => field(t('yourPhone'), 'phone', value, 'tel', 'maxlength="20" autocomplete="tel" placeholder="0300 1234567" dir="ltr"');
  // Each check says what is wrong and puts the cursor there.
  const fail = (key, input) => { toast(t(key)); input?.focus(); return null; };
  const goodPhone = (form) => (C.validPhone(f(form, 'phone').value) ? f(form, 'phone').value : fail('badPhone', f(form, 'phone')));
  function newPinOf(form) {
    const a = f(form, 'pin'), b = f(form, 'pin2');
    if (!/^\d{6}$/.test(a.value)) return fail('badPin', a);
    return a.value === b.value ? a.value : fail('pinDiffer', b);
  }
  async function checkPin(p, input) {
    const r = await A.verify(p, input.value);
    if (r === 'ok') return true;
    input.value = '';
    return !!fail(r === 'locked' ? 'locked' : 'wrongPin', input);
  }

  function doorPage(el, role) {
    const d = DOORS[role], known = A.people().filter((p) => p.roles.includes(role));
    const mode = view.mode || (known.length ? 'login' : 'signup'), old = A.oldRegister();
    const login = () => `<form data-login>${phoneField(known.length === 1 ? '0' + known[0].phone.replace(/^92/, '') : '')}${pinField(t('pin'), 'pin')}
      <button class="btn">${t('login')}</button><button type="button" class="textbtn" data-forgot>${t('forgotPin')}</button></form>`;
    const signup = () => `<form data-signup>${role === 'farm' ? field(t('yourFarm'), 'farmname', '', 'text', 'maxlength="60" autocomplete="off"') : ''}
      ${field(t(d.nameLabel), 'who', '', 'text', 'maxlength="60" autocomplete="name"')}${phoneField()}
      <div class="two">${pinField(t('pin'), 'pin')}${pinField(t('pin2'), 'pin2')}</div>
      ${role === 'me' ? `<h3>${t('mySettings')}</h3><div class="two">${numField(t('litres'), 'qty', 1)}${numField(t('rate'), 'rate', 220)}</div>` : ''}
      ${d.also ? `<label class="check"><input type="checkbox" name="also"><span>${t(d.alsoText)}<small>${t('alsoHint')}</small></span></label>` : ''}
      ${old ? `<label class="check"><input type="checkbox" name="old" checked><span>${t('keepOld')}</span></label>` : ''}
      <button class="btn">${t('signup')}</button><p class="note">${t(CL.ready ? 'onlineNote' : 'phoneOnly')}</p><button type="button" class="textbtn" data-privacy>${t('privacy')}</button></form>`;
    el.innerHTML = `<div class="cover door">${icon(d.icon)}<div><h2>${t(d.title)}</h2><p>${t(d.hint)}</p></div></div>
      ${pendingJoin && role === 'me' ? `<p class="note ok">${t('joinFirst')}</p>` : ''}${seg('mode', ['login', 'signup'], mode)}${mode === 'login' ? login() : signup()}
`;
    on(el, '[data-mode]', (b) => { view.mode = b.dataset.mode; render(); });
    on(el, '[data-forgot]', () => forgotPin(role, f($('[data-login]', el), 'phone').value));
    on(el, '[data-privacy]', () => openPolicy());
    // Hashing a PIN takes a moment on a cheap phone: block double taps meanwhile.
    const submit = (sel, fn) => on(el, sel, async (form, e) => {
      e.preventDefault();
      if (!window.crypto?.subtle) { toast(t('needHttps')); return; }
      const b = $('.btn', form); b.disabled = true;
      try { await fn(form); } catch { toast(t('saveFailed')); } finally { b.disabled = false; }
    }, 'submit');

    submit('[data-login]', async (form) => {
      const phone = goodPhone(form); if (!phone) return;
      const p = A.byPhone(phone);
      if (!p) { await loginHere(form, phone, role); return; }
      const pin = f(form, 'pin').value, old4 = pin.length === 4;
      const r = await A.verify(p, pin);
      // The PIN may have been reset on another phone: then the online account knows it and this phone does not.
      const moved = r === 'wrong' && CL.ready && /^\d{6}$/.test(pin) && await CL.signin(p.phone, pin).catch(() => null);
      if (moved) { await A.setPin(p.id, pin); CL.keep(p.id, moved); bk(p.id, { code: false }); }
      else if (r !== 'ok') { f(form, 'pin').value = ''; fail(r === 'locked' ? 'locked' : 'wrongPin', f(form, 'pin')); return; }
      enter(p.id, p.roles.includes(role) ? role : p.roles[0]);
      if (!old4) goOnline(pin);                             // a 4-digit PIN goes online once it is replaced
      if (!p.roles.includes(role)) offerRole(role);        // right person, but no such register yet
      else if (old4) changePin(false);                      // made before PINs had 6 digits
    });
    submit('[data-signup]', async (form) => {
      const name = nameOf(form), farmName = f(form, 'farmname')?.value.trim() || '';
      const phone = name && goodPhone(form); if (!phone) return;
      let p = A.byPhone(phone);
      const pin = p ? f(form, 'pin').value : newPinOf(form); if (!p && !pin) return;
      const qty = role === 'me' ? positive(f(form, 'qty')) : 1, rate = qty && (role === 'me' ? positive(f(form, 'rate')) : 1); if (!rate) return;
      const want = [role, ...(f(form, 'also')?.checked ? [d.also] : [])], takeOld = old && f(form, 'old')?.checked;
      if (p?.roles.includes(role)) { view.mode = 'login'; render(); toast(t('haveAccount')); return; }
      if (p) {
        // Same number, new kind of account: the same PIN proves it is the same person, and links them.
        const r = await A.verify(p, pin);
        if (r !== 'ok') { fail(r === 'locked' ? 'locked' : 'linkPin', f(form, 'pin')); return; }
        p = A.addRoles(p.id, want);
      } else { p = await A.signup({ name, phone, pin, roles: want }); bk(p.id, { shown: true, told: true }); }   // the sign-up page says it
      // An old register is only taken by an account that has nothing yet, so nothing is overwritten.
      const have = A.load(p.id), data = have || (takeOld && old) || C.blank();
      if (!have && takeOld) A.claimOld(p.id);
      if (farmName) data.farm.name = farmName;
      if (role === 'delivery' || !data.name) data.name = name;
      if (role === 'me') Object.assign(data.me, { qty, rate });
      A.save(p.id, data);
      enter(p.id, role);
      goOnline(pin);
    });
  }
  // An account made on another phone: the number and PIN open it here, and its last backup comes with it.
  // Nothing is made on this phone until all of that has arrived.
  async function loginHere(form, phone, role) {
    const pin = f(form, 'pin').value, b = $('.btn', form), label = b.textContent;
    if (!CL.ready) { fail('noAccount', f(form, 'phone')); return; }
    if (!/^\d{6}$/.test(pin)) { fail('badPin', f(form, 'pin')); return; }
    b.textContent = t('connecting');
    try { await openHere(phone, pin, role); }
    catch (err) { if (err.notFound) fail('noAccountOnline', f(form, 'phone')); else toast(t('noSignal')); }
    finally { b.textContent = label; }
  }
  async function openHere(phone, pin, role) {
    let session, row;
    try { session = await CL.signin(C.waNumber(phone), pin); CL.keep('new', session); row = await CL.backup('new'); }
    catch (err) { throw Object.assign(err, { notFound: err.status === 400 && !session }); }
    finally { CL.forget('new'); }
    const old = row && C.openBackup(row.data), roles = old?.roles.length ? old.roles : [role];
    const p = await A.signup({ name: old?.name || '', phone, pin, roles });
    CL.keep(p.id, session);
    A.save(p.id, old?.register || C.blank());
    if (old) store.setItem('dairytrio.links.' + p.id, JSON.stringify(old.links));
    bk(p.id, { shown: true, told: true, checked: true });
    enter(p.id, roles.includes(role) ? role : roles[0]);
    toast(t(old ? 'recordsBack' : 'noCopies'));
  }
  // From the menu it asks for the current PIN; right after an old PIN was accepted it does not.
  function changePin(ask = true) {
    openSheet(t('changePin'), ask ? '' : t('longerPin'), `<form>${ask ? pinField(t('curPin'), 'cur') : ''}<div class="two">${pinField(t('newPin'), 'pin')}${pinField(t('pin2'), 'pin2')}</div><button class="btn">${t('save')}</button></form>`,
      (el) => on(el, 'form', async (form, e) => {
        e.preventDefault();
        const pin = newPinOf(form); if (!pin) return;
        if (ask && !await checkPin(A.get(person.id), f(form, 'cur'))) return;
        person = await A.setPin(person.id, pin); sheet.close();
        if (online()) { try { await CL.setPin(person.id, pin); } catch { toast(t('onlinePinOld')); return; } } else goOnline(pin);
        toast(t('saved'));
      }, 'submit'), ask ? openMenu : null);
  }
  /* ---------- forgotten PIN ---------- */
  // The number alone never resets a PIN. It takes the recovery code, or a code by SMS where that is switched on.
  // The database checks the code, counts wrong tries and signs every other phone out.
  function forgotPin(role, phone = '', how = 'code', sms = null, sent = false) {
    if (!CL.ready) { toast(t('phoneOnly')); return; }
    const code = field(t(how === 'sms' ? 'smsCode' : 'recCode'), 'code', '', 'text', how === 'sms' ? 'inputmode="numeric" maxlength="10" autocomplete="one-time-code" dir="ltr"' : 'maxlength="20" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="XXXX-XXXX-XXXX" dir="ltr"');
    const pins = `<div class="two">${pinField(t('newPin'), 'pin')}${pinField(t('pin2'), 'pin2')}</div>`;
    const ready = how === 'code' || sent;
    openSheet(t('forgotPin'), '', `${sms ? seg('how', ['byCode', 'bySms'], how === 'sms' ? 'bySms' : 'byCode') : ''}<p>${t(how === 'code' ? 'codeWhy' : sent ? 'smsSent' : 'smsWhy')}</p>
      <form>${phoneField(phone)}${ready ? code + pins : ''}<button class="btn">${t(ready ? 'resetPin' : 'sendSms')}</button></form>
      ${sent ? `<button class="textbtn" data-again>${t('smsAgain')}</button>` : ''}${how === 'code' ? `<p class="note">${t('codeLost')}</p>` : ''}`, (el) => {
      const typed = () => f($('form', el), 'phone').value;
      on(el, '[data-how]', (x) => forgotPin(role, typed(), x.dataset.how === 'bySms' ? 'sms' : 'code', sms));
      on(el, '[data-again]', () => forgotPin(role, typed(), 'sms', sms));
      on(el, 'form', async (form, e) => {
        e.preventDefault();
        const number = goodPhone(form); if (!number) return;
        const b = $('.btn', form), to = C.waNumber(number);
        if (!ready) {
          b.disabled = true;
          try {
            const r = await CL.sendSms(to);
            if (r.status === 'sent') forgotPin(role, number, 'sms', sms, true); else toast(t(r.status === 'number' ? 'badPhone' : 'smsOff'));
          } catch { toast(t('noSignal')); } finally { b.disabled = false; }
          return;
        }
        if (!f(form, 'code').value.trim()) { fail('codeWrong', f(form, 'code')); return; }
        const pin = newPinOf(form); if (!pin) return;
        b.disabled = true;
        try {
          const r = await (how === 'sms' ? CL.resetBySms : CL.resetPin)(to, f(form, 'code').value.trim(), pin);
          if (r.status !== 'ok') { fail(r.status === 'locked' ? 'codeLocked' : 'codeWrong', f(form, 'code')); return; }
          await afterReset(number, pin, role, r.code);
        } catch (err) { toast(t(err.status === 404 ? 'onlineSetup' : 'noSignal')); }
        finally { b.disabled = false; }
      }, 'submit');
    });
    if (sms === null) CL.smsOn().then((yes) => {
      const form = $('form', sheet);
      if (!yes || !sheet.open || !form || !f(form, 'code') || f(form, 'code').value || f(form, 'pin')?.value || $('h2', sheet)?.textContent !== t('forgotPin')) return;
      forgotPin(role, f(form, 'phone').value, how, true);
    });
  }
  // The PIN is already changed online. This phone follows, and the person sees the code that replaces the used one.
  async function afterReset(phone, pin, role, code) {
    const p = A.byPhone(phone);
    if (p) {
      await A.setPin(p.id, pin); CL.forget(p.id); bk(p.id, { code: false });
      enter(p.id, p.roles.includes(role) ? role : p.roles[0]);
      showCode(code, 'pinReset'); goOnline(pin);
    } else {
      try { await openHere(phone, pin, role); } catch { /* the new PIN opens it once there is signal */ }
      showCode(code, 'pinReset');
    }
  }
  // Straight after signing in the PIN is still at hand, so an account with no code yet is shown one.
  async function firstCode(w) {
    if (bk(w.id).code || sheet.open) return;
    try {
      const r = await CL.makeCode(w.id, w.pin, true);
      if (person?.id !== w.id) return;
      if (r.status === 'have') { bk(w.id, { code: true }); showBanner(); } else if (r.code && !sheet.open) showCode(r.code);
    } catch { /* the bar under the title offers it again */ }
  }
  // From the menu or the bar. It needs the PIN, so an unlocked phone is not enough to get a code.
  function askCode(parent) {
    openSheet(t('recCode'), '', `<p>${t('codeAsk')}</p><form>${pinField(t('curPin'), 'cur')}<button class="btn">${t('getCode')}</button></form>`, (el) => on(el, 'form', async (form, e) => {
      e.preventDefault();
      const b = $('.btn', form), id = person.id; b.disabled = true;
      try {
        const r = await CL.makeCode(id, f(form, 'cur').value);
        if (person?.id !== id) return;
        if (r.status === 'ok') showCode(r.code); else { f(form, 'cur').value = ''; fail(r.status === 'locked' ? 'codeLocked' : 'wrongPin', f(form, 'cur')); }
      } catch (err) { toast(t(err.status === 404 ? 'onlineSetup' : 'noSignal')); }
      finally { b.disabled = false; }
    }, 'submit'), parent);
  }
  // The code is shown once and never kept on the phone. It replaces the earlier one only when "I have saved it" is pressed.
  function showCode(code, note) {
    const p = person;
    openSheet(t('recCode'), note ? t(note) : '', `<p>${t('codeSave')}</p><p class="code" dir="ltr">${esc(code)}</p>
      ${p ? `<a class="btn wa" target="_blank" rel="noopener" href="https://wa.me/${p.phone}?text=${encodeURIComponent(t('codeMsg') + ' ' + code)}">${t('codeSend')}</a>` : ''}
      <button class="btn" data-saved>${t('codeSaved')}</button><p class="note">${t('codeSecret')}</p>`, (el) => on(el, '[data-saved]', async (b) => {
      if (!p) { sheet.close(); return; }
      b.disabled = true;
      try {
        if (!await CL.confirmCode(p.id, code)) throw new Error('not kept');
        bk(p.id, { code: true }); sheet.close(); showBanner(); toast(t('saved'));
      } catch { toast(t('noSignal')); } finally { b.disabled = false; }
    }));
  }

  function enter(id, role) {
    asks = []; houses = []; joined = []; sentAt = 0; sent.clear(); syncSoon();
    const lang = S.lang;
    person = A.get(id); demo = false; seen = A.raw(id); S = parsed(seen) || C.blank();
    Object.assign(S, { lang, role });
    view.door = null; view.mode = null; view.tab = null; view.day = false; A.remember(id, role); save(); setHash(''); render();
    if (pendingBill) { const b = pendingBill; pendingBill = null; takeBill(b); }
  }
  function logout() {
    backupOnline(true);
    if (person && CL.ready) stopPush(person.id).catch(() => {});       // the next person gets no one else's alerts
    waiting = null; pendingJoin = null; joinAgain = false; asks = []; houses = []; joined = []; sentAt = 0; sent.clear(); A.logout(); const lang = S.lang; person = null; S = C.blank(); S.lang = lang; view.door = null; view.tab = null; view.q = ''; render();
  }
  function switchTo(role) { S.role = role; view.tab = null; view.day = false; if (person) A.remember(person.id, role); save(); render(); }
  function offerRole(role, parent) {
    openSheet(t(DOORS[role].add), t(DOORS[role].hint), `<form>${role === 'farm' ? field(t('yourFarm'), 'farmname', S.farm.name, 'text', 'maxlength="60"') : ''}
      ${role !== 'me' ? `<p class="note">${t('alsoHint')}</p>` : ''}<button class="btn">${t(DOORS[role].add)}</button></form>`, (el) => on(el, 'form', (form, e) => {
      e.preventDefault(); sheet.close();
      if (role === 'farm') S.farm.name = f(form, 'farmname').value.trim();
      person = A.addRoles(person.id, [role]); switchTo(role);
    }, 'submit'), parent);
  }
  function startDemo() { demo = true; person = null; S = demoState(C, S.lang); S.role = 'delivery'; view.door = null; view.shift = 'am'; view.tab = null; view.day = false; setHash(''); render(); }

  function leaveDemo() { demo = false; const s = A.session(); if (s) enter(s.person.id, s.role); else logout(); }

  /* ---------- light and dark ---------- */
  // Light for everyone, whatever the phone uses, until the person presses the switch; then their choice stays.
  const LOOK = 'dairytrio.look';
  const look = () => (store.getItem(LOOK) === 'dark' ? 'dark' : 'light');
  function showLook() {
    const now = look(), other = now === 'dark' ? 'light' : 'dark', b = $('#look');
    document.documentElement.dataset.look = now;
    b.innerHTML = icon(now === 'dark' ? 'sun' : 'moon');
    b.setAttribute('aria-label', t(other === 'dark' ? 'toDark' : 'toLight')); b.title = b.getAttribute('aria-label');
    $('meta[name=theme-color]').content = getComputedStyle(document.documentElement).getPropertyValue('--cover').trim();
  }
  // No full redraw here: that would wipe a half-filled form.
  $('#look').onclick = () => { store.setItem(LOOK, look() === 'dark' ? 'light' : 'dark'); showLook(); };

  /* ---------- back ---------- */
  // Every screen has a depth: 0 is the start, and each level down adds one browser history step.
  // So the arrow on screen and the phone's own Back button always do the same thing.
  const depth = () => {
    const tabs = ROLES[S.role];
    if (!tabs) return view.door ? 1 : 0;
    return (demo ? 1 : 0) + (view.day || view.tab !== tabs[0][0] ? 1 : 0);
  };
  function goUp() {
    const tabs = ROLES[S.role];
    if (tabs && view.day) { closeDay(); render(); scrollTo(0, 0); } else if (tabs && view.tab !== tabs[0][0]) { view.tab = null; render(); } else if (demo) leaveDemo(); else if (view.door) openDoor(null);
  }
  let settling = false;                                  // true while our own history.go() is on its way
  let starting = true;                                   // history waits until the first screen is decided
  function syncHistory() {
    if (settling || starting) return;
    const want = depth(); let at = history.state?.n || 0;
    if (at > want) { settling = true; history.go(want - at); return; }
    while (at < want) history.pushState({ n: ++at }, '');
  }
  addEventListener('popstate', () => {
    if (settling) { settling = false; syncHistory(); return; }
    if (/^#[bj]=/.test(location.hash)) return;           // a link was opened, not Back
    if ((history.state?.n || 0) >= depth()) { syncHistory(); return; }
    if (sheet.open) { sheet.close(); syncHistory(); return; }
    setHash(''); goUp();
  });
  $('#back').onclick = goUp;

  let drawn = '';
  function render() {
    grouped = null;
    document.documentElement.lang = S.lang;
    document.documentElement.dir = S.lang === 'ur' ? 'rtl' : 'ltr';
    $('#lang').textContent = S.lang === 'ur' ? 'English' : 'اردو';
    $('#lang').lang = S.lang === 'ur' ? 'en' : 'ur';
    $('#menu').textContent = t('menu');
    showBanner();
    const main = $('#main'), nav = $('#tabs'), tabs = ROLES[S.role];
    // Cover colour follows the register, so nobody writes in the wrong one.
    document.documentElement.dataset.role = tabs ? S.role : view.door || '';
    showLook();
    $('#menu').hidden = !tabs;
    $('#back').innerHTML = icon('back'); $('#back').setAttribute('aria-label', t('back'));
    const mine = tabs ? roles() : [], sw = $('#switch');
    sw.innerHTML = mine.length > 1 ? ['farm', 'delivery', ...(linked() ? ['both'] : []), 'me'].filter((r) => r === 'both' || mine.includes(r))
      .map((r) => `<button data-sw="${r}" ${r === S.role ? 'aria-current="true"' : ''}>${t(r === 'both' ? 'swBoth' : DOORS[r].sw)}</button>`).join('') : '';
    on(sw, 'button', (b) => switchTo(b.dataset.sw));
    if (!tabs) {
      nav.innerHTML = ''; $('#title').textContent = 'Dairy Trio'; drawn = '';
      const box = document.createElement('div'); main.replaceChildren(box);
      if (view.door) doorPage(box, view.door); else chooseDoor(box);
      showBack();
      return;
    }
    const current = tabs.find(([k]) => k === view.tab) || tabs[0];
    view.tab = current[0];
    if (view.tab !== 'round') view.day = false;
    $('#title').textContent = t(view.tab);
    nav.innerHTML = tabs.length < 2 ? '' : tabs.map(([k]) => `<button data-tab="${k}" ${k === view.tab ? 'aria-current="page"' : ''}>${icon(k)}<span>${t(k)}</span></button>`).join('');
    on(nav, 'button', (b) => { closeDay(); view.tab = b.dataset.tab; render(); });
    // Keep the grid where the user was scrolled after marking a cell; otherwise show today.
    const id = `${S.role}.${view.tab}.${view.month}.${S.lang}`, old = $('.grid', main), pos = old && drawn === id && [old.scrollLeft, old.scrollTop];
    // Each screen gets a fresh element, so old listeners can never pile up.
    const box = document.createElement('div');
    main.replaceChildren(box); current[1](box);
    const grid = $('.grid', box);
    if (grid && pos) [grid.scrollLeft, grid.scrollTop] = pos;
    else if (grid && $('th.now', grid)) {
      const g = grid.getBoundingClientRect(), n = $('th.now', grid).getBoundingClientRect();
      // Today goes at the far edge, so the days just filled in are the ones in view.
      grid.scrollLeft += S.lang === 'ur' ? n.left - g.left : n.right - g.right;
    }
    if (drawn.split('.').slice(0, 2).join('.') !== `${S.role}.${view.tab}`) scrollTo(0, 0);
    drawn = id;
    showBack();
    autoAway();
  }
  // The logo and the arrow share one place: logo at the start, arrow everywhere else.
  function showBack() { $('#back').hidden = depth() === 0; $('#mark').hidden = depth() > 0; syncHistory(); }

  $('#lang').onclick = () => { S.lang = S.lang === 'ur' ? 'en' : 'ur'; store.setItem(LANG, S.lang); save(); render(); };
  $('#menu').onclick = openMenu;
  // #farm, #rider and #home open that login page directly, so each can be shared on its own.
  function followHash() {
    if (location.hash.startsWith('#b=')) { receiveBill(); return; }
    if (location.hash.startsWith('#j=')) { receiveJoin(); return; }
    const role = Object.keys(DOORS).find((r) => '#' + DOORS[r].hash === location.hash);
    if (!role || (view.door === role && !person)) return;
    if (demo || !person) { if (demo) logout(); openDoor(role); } else if (person.roles.includes(role)) { setHash(''); switchTo(role); } else { setHash(''); offerRole(role); }
  }
  addEventListener('hashchange', followHash);
  // Another open copy saved: show its marks here too. An open form is left alone; save() merges it later.
  function pull() {
    if (demo || !person) return;
    if (!A.get(person.id)) { sheet.close(); logout(); return; }   // deleted in another copy
    if (sheet.open || !mergeOthers()) return;
    render();
  }
  addEventListener('storage', (e) => { if (person && (e.key === A.key(person.id) || e.key === 'dairytrio.people')) pull(); });
  sheet.addEventListener('close', pull);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) pull(); });
  // A phone left open overnight must not keep writing into yesterday.
  let shownDay = today();
  document.addEventListener('visibilitychange', () => {
    if (document.hidden || shownDay === today() || sheet.open) return;
    if (view.date === shownDay) view.date = today();
    shownDay = today(); view.month = C.monthOf(shownDay); render();
  });
  const last = A.session();
  if (location.search.includes('demo')) startDemo();
  else if (last) { const h = location.hash; enter(last.person.id, last.role); if (h) history.replaceState(history.state, '', h); }
  else render();
  followHash();
  starting = false; syncHistory();

  // The app is ready behind the loading screen. On the first open let the short animation finish;
  // a tap skips it, and a reload never waits.
  clearTimeout(window.slow);
  const splash = $('#splash'), still = matchMedia('(prefers-reduced-motion:reduce)').matches;
  const reveal = () => { splash.classList.add('gone'); setTimeout(() => { splash.remove(); showBanner(); }, 500); };
  splash.onclick = reveal;
  setTimeout(reveal, document.documentElement.dataset.opened || still ? 0 : Math.max(0, 3800 - performance.now()));
  try { sessionStorage.setItem('dairytrio.opened', '1'); } catch { /* it just plays again next time */ }

  // Ask the browser not to evict the register when the phone runs low on space.
  navigator.storage?.persist?.().catch?.(() => {});
  navigator.serviceWorker?.register('sw.js').catch(() => {});
})();
