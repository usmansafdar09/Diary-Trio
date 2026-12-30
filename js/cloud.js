// Everything that talks to the online database. Plain fetch and no library, so the app stays small and
// opens offline. The rest of the app only calls this file.
function createCloud(config, store) {
  'use strict';
  const base = String(config?.url || '').trim().replace(/\/+$/, ''), apikey = String(config?.key || '').trim();
  const keyOf = (id) => 'dairytrio.cloud.' + id;
  const outKey = (id) => 'dairytrio.out.' + id;          // set when the server signed this phone out
  const session = (id) => { try { return JSON.parse(store.getItem(keyOf(id))); } catch { return null; } };
  const keep = (id, r) => {
    const s = { uid: r.user.id, access: r.access_token, refresh: r.refresh_token, expires: Date.now() + r.expires_in * 1000 };
    store.setItem(keyOf(id), JSON.stringify(s)); store.removeItem(outKey(id));
    return s;
  };

  async function http(path, { method = 'GET', body, token, prefer, wait = 15000 } = {}) {
    const headers = { apikey, 'Content-Type': 'application/json' };
    if (token) headers.Authorization = 'Bearer ' + token;
    if (prefer) headers.Prefer = prefer;
    const res = await fetch(base + path, { method, headers, body: body && JSON.stringify(body), signal: AbortSignal.timeout?.(wait) });
    const text = await res.text();
    let data = null;
    try { data = text ? JSON.parse(text) : null; } catch { /* not JSON */ }
    if (!res.ok) throw Object.assign(new Error(data?.msg || data?.message || data?.error_description || data?.error || res.statusText), { status: res.status, code: data?.error_code || data?.code });
    return data;
  }

  // The name an account signs in with, made by the database from the mobile number.
  // Status 404: an older database, where the number itself is used.
  const loginId = (phone) => http('/rest/v1/rpc/login_id', { method: 'POST', body: { p_phone: phone } })
    .catch((e) => { if (e.status === 404) return phone; throw e; });
  // Signs in to an account that already exists online. Status 400: no such number and PIN.
  const enterAs = (login, pin) => http('/auth/v1/token?grant_type=password', { method: 'POST', body: { phone: '+' + login, password: pin } });
  const signin = async (phone, pin) => {
    let login;
    try { login = await loginId(phone); } catch (e) { throw Object.assign(new Error('no login code'), { cause: e }); }   // not a wrong PIN
    return enterAs(login, pin);
  };
  // Signs in with the same number and PIN as on the phone; makes the online account the first time.
  async function connect(id, phone, pin) {
    const login = await loginId(phone), body = { phone: '+' + login, password: pin };
    try { return keep(id, await enterAs(login, pin)); }
    catch (e) { if (e.status !== 400) throw e; }
    let made;
    try { made = await http('/auth/v1/signup', { method: 'POST', body }); }
    catch (e) { if (/already/i.test(e.message)) throw Object.assign(new Error('wrong pin'), { wrongPin: true }); throw e; }
    if (!made?.access_token) throw Object.assign(new Error('setup'), { setup: true });   // "Confirm phone" is still on
    return keep(id, made);
  }

  // A signed-in request. The sign-in lasts an hour, so it is renewed quietly.
  async function call(id, path, options = {}) {
    let s = session(id);
    if (!s) throw new Error('not connected');
    if (s.expires < Date.now() + 60000) {
      // A sign-in the server no longer accepts is dropped, so the app asks for the PIN instead of failing quietly.
      try { s = keep(id, await http('/auth/v1/token?grant_type=refresh_token', { method: 'POST', body: { refresh_token: s.refresh } })); }
      catch (e) { if (e.status === 400 && session(id)?.refresh === s.refresh) { store.removeItem(keyOf(id)); store.setItem(outKey(id), '1'); } throw e; }
    }
    return http(path, { ...options, token: s.access });
  }
  const rest = (id, path, options) => call(id, '/rest/v1/' + path, options);
  const enc = encodeURIComponent;

  return {
    ready: !!(base && apikey), session, connect, signin, loginId, keep, keyOf,
    forget: (id) => store.removeItem(keyOf(id)),
    setPin: (id, pin) => call(id, '/auth/v1/user', { method: 'PUT', body: { password: pin } }),
    signedOut: (id) => !!store.getItem(outKey(id)),
    // forgotten PIN. Each answers { status, code }: ok, wrong, locked, have (a code was already saved).
    makeCode: (id, pin, missing) => rest(id, 'rpc/make_recovery_code', { method: 'POST', body: { p_pin: pin, p_missing: !!missing } }),
    confirmCode: (id, code) => rest(id, 'rpc/confirm_recovery_code', { method: 'POST', body: { p_code: code } }),
    resetPin: (phone, code, pin) => http('/rest/v1/rpc/reset_pin', { method: 'POST', body: { p_phone: phone, p_code: code, p_pin: pin } }),
    smsOn: () => http('/functions/v1/reset').then((r) => r?.on === true, () => false),
    sendSms: (phone) => http('/functions/v1/reset', { method: 'POST', body: { phone } }),
    resetBySms: (phone, code, pin) => http('/functions/v1/reset', { method: 'POST', body: { phone, code, pin }, wait: 30000 }),
    // rider
    myHouses: (id) => rest(id, `shares?select=id,house,code,home&rider=eq.${session(id).uid}`),
    share: async (id, house) => (await rest(id, 'shares?on_conflict=rider,house&select=id,house,code,home', { method: 'POST', body: { house }, prefer: 'resolution=ignore-duplicates,return=representation' }))[0]
      || (await rest(id, `shares?select=id,house,code,home&rider=eq.${session(id).uid}&house=eq.${enc(house)}`))[0],
    unshare: (id, share) => rest(id, `shares?id=eq.${enc(share)}`, { method: 'DELETE' }),
    send: (id, share, book) => rest(id, `shares?id=eq.${enc(share)}`, { method: 'PATCH', body: { book, updated_at: new Date().toISOString() } }),
    // Status 404: an older database, so sharing carries on without messages.
    asks: (id) => rest(id, 'rpc/list_requests', { method: 'POST', body: {} }).catch((e) => { if (e.status === 404) return []; throw e; }),
    answer: (id, ask, status) => rest(id, 'rpc/answer_request', { method: 'POST', body: { p_id: ask, p_status: status } }),
    // home
    join: (id, code) => rest(id, 'rpc/join_house', { method: 'POST', body: { join_code: code } }),
    books: (id) => rest(id, `shares?select=id,book,updated_at&home=eq.${session(id).uid}&order=updated_at.desc`),
    ask: (id, share, kind, from, to, note) => rest(id, 'rpc/send_request', { method: 'POST', body: { p_share: share, p_kind: kind, p_from: from, p_to: to, p_note: note.slice(0, 500) } }),
    // notifications: the public key comes from the server function, so config.js needs nothing new
    pushKey: async () => (await http('/functions/v1/notify')).publicKey,
    savePush: (id, sub, lang, unit) => rest(id, 'rpc/save_push', { method: 'POST', body: { p_endpoint: sub.endpoint, p_p256dh: sub.keys.p256dh, p_auth: sub.keys.auth, p_lang: lang, p_unit: unit } }),
    dropPush: (id, endpoint) => rest(id, `push_subs?endpoint=eq.${enc(endpoint)}`, { method: 'DELETE' }),
    // automatic backup: one copy a day for each phone. Large registers get longer on a weak signal.
    saveBackup: (id, device, day, data) => rest(id, 'rpc/save_backup', { method: 'POST', body: { p_device: device, p_day: day, p_data: data }, wait: 60000 }),
    backups: (id) => rest(id, 'rpc/list_backups', { method: 'POST', body: {} }),
    backup: async (id, row) => (await rest(id, 'rpc/read_backup', { method: 'POST', body: row ? { p_device: row.device, p_day: row.day } : {}, wait: 60000 }))[0] || null,
    // both
    deleteMe: async (id) => { await rest(id, 'rpc/delete_me', { method: 'POST', body: {} }); store.removeItem(keyOf(id)); },
  };
}
if (typeof module !== 'undefined') module.exports = createCloud;
