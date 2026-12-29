// People, PINs and sign-in on this phone. The rest of the app only calls this file,
// so a server login can replace it later without touching the screens.
//
// Honest limit: this is a lock for casual eyes. Data on the phone is not encrypted,
// and an account exists only on the phones where it was made or logged in.
function createAccounts(store, C) {
  'use strict';
  const PEOPLE = 'dairytrio.people', SESSION = 'dairytrio.session', CLAIMED = 'dairytrio.claimed';
  const dataKey = (id) => 'dairytrio.data.' + id;
  const read = (k, fallback) => { try { return JSON.parse(store.getItem(k)) ?? fallback; } catch { return fallback; } };
  const write = (k, v) => store.setItem(k, JSON.stringify(v));

  const people = () => read(PEOPLE, []);
  const update = (p) => { write(PEOPLE, [...people().filter((x) => x.id !== p.id), p]); return p; };
  const byPhone = (phone) => people().find((p) => p.phone === C.waNumber(phone));

  // The PIN itself is never stored, only a slow salted hash of it.
  async function hash(pin, salt) {
    const enc = new TextEncoder();
    const key = await crypto.subtle.importKey('raw', enc.encode(pin), 'PBKDF2', false, ['deriveBits']);
    const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: enc.encode(salt), iterations: 150000 }, key, 256);
    return [...new Uint8Array(bits)].map((b) => b.toString(16).padStart(2, '0')).join('');
  }
  const newSalt = () => [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join('');

  async function signup({ name, phone, pin, roles }) {
    const salt = newSalt();
    return update({ id: newSalt().slice(0, 12), name, phone: C.waNumber(phone), roles, salt, hash: await hash(pin, salt), tries: 0, lockedUntil: 0 });
  }
  // Five wrong PINs lock the account for a minute, so PINs can't be guessed by trying them one after another.
  async function verify(p, pin) {
    if (Date.now() < p.lockedUntil) return 'locked';
    if (await hash(pin, p.salt) === p.hash) { update({ ...p, tries: 0, lockedUntil: 0 }); return 'ok'; }
    const tries = p.tries + 1;
    update({ ...p, tries: tries % 5, lockedUntil: tries >= 5 ? Date.now() + 60000 : 0 });
    return tries >= 5 ? 'locked' : 'wrong';
  }
  const fresh = (id) => people().find((p) => p.id === id);
  async function setPin(id, pin) {
    const salt = newSalt();
    return update({ ...fresh(id), salt, hash: await hash(pin, salt), tries: 0, lockedUntil: 0 });
  }
  const addRoles = (id, roles) => { const p = fresh(id); return update({ ...p, roles: [...new Set([...p.roles, ...roles])] }); };

  // A register kept before accounts existed goes to one account, once. The old copy is never changed.
  function oldRegister() {
    if (store.getItem(CLAIMED)) return null;
    for (const k of ['dairytrio.v2', 'dairytrio.v1']) { const s = C.normalise(read(k, null)); if (s) return s; }
    return null;
  }
  // Deletes one account and everything kept for it on this phone, including the older
  // register it took over, which would otherwise stay behind as a second copy.
  function remove(id) {
    write(PEOPLE, people().filter((p) => p.id !== id));
    for (const k of [dataKey(id), 'dairytrio.later.' + id, 'dairytrio.awayseen.' + id, 'dairytrio.cloud.' + id, 'dairytrio.links.' + id, 'dairytrio.backup.' + id]) store.removeItem(k);
    if (read(SESSION, null)?.id === id) store.removeItem(SESSION);
    if (store.getItem(CLAIMED) === id) for (const k of ['dairytrio.v1', 'dairytrio.v2', CLAIMED]) store.removeItem(k);
  }
  return {
    remove, people, byPhone, signup, verify, setPin, addRoles, oldRegister, get: fresh,
    claimOld: (id) => store.setItem(CLAIMED, id),
    session: () => { const s = read(SESSION, null); const p = s && fresh(s.id); return p ? { person: p, role: s.role } : null; },
    remember: (id, role) => write(SESSION, { id, role }),
    logout: () => store.removeItem(SESSION),
    load: (id) => C.normalise(read(dataKey(id), null)),
    raw: (id) => store.getItem(dataKey(id)),          // the saved text, to notice another copy's writes
    key: dataKey,
    save: (id, S) => write(dataKey(id), S),
  };
}
if (typeof module !== 'undefined') module.exports = createAccounts;
