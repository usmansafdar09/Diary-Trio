# Dairy Trio: brief for a security tester

## Scope
Static web app (plain HTML, CSS, JavaScript) with a service worker, and optional sharing through Supabase (`cloud.js`, `supabase/schema.sql`). Test your own copy and your own Supabase project with made-up data only.

## Where things are
- `accounts.js`: sign-up, PIN hashing (PBKDF2-SHA-256, 150,000 rounds), lock after 5 wrong tries, account deletion.
- `core.js`: `normalise()` cleans every loaded or restored record; `encodeBill`/`decodeBill` handle bill links.
- `app.js`: screens. All typed text should pass through `esc()` before reaching HTML.
- `localStorage` keys start with `dairytrio.`.

## Known weaknesses (please confirm and rank)
- Records and backup files are not encrypted. Anyone with the unlocked phone and developer tools can read them.
- The PIN is a screen lock only. A 6-digit hash can be guessed offline.
- "Forgot PIN" resets with just the mobile number.
- No Content Security Policy.
- Online sign-in is phone number and 6-digit PIN, with numbers not verified. Sessions are kept in `localStorage`.
- Incoming bill links are still accepted, although the app no longer sends them.

## Please check
1. Script injection through names, addresses, restored backup files and `#b=` links.
2. Formula injection in the Excel (CSV) export.
3. Service worker caching and update behaviour on a shared domain (`github.io`).
4. Whether deleting an account leaves readable data behind.
5. Row Level Security: can any user read or change another's shares or requests? Can join codes or PINs be guessed?
