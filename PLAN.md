# Dairy Trio: product plan

## The problem
Riders log milk in a paper register and households keep it in their heads.
At month end nobody is sure how many days there were, how many were skipped, or what is owed.

## Three users
| User | Daily job | Month-end answer |
|---|---|---|
| Farm owner | Milk from buffalo, cow, goat; who took it; what was not sold | Produced vs sold, income |
| Rider (middleman) | Tick each house | Each house's days, litres, balance |
| Household | Mark the days milk came | What do I owe? |

## Phases
| Phase | What | Move on when |
|---|---|---|
| **1 (this build)** | All three registers, offline; a login page each for farm, rider and home; one login for a person with both a farm and a round; bill link; farm costs | 2–3 riders use it for a full month and their totals match paper |
| 2 | Sync and linking: rider adds a house, household sees the same entries and can dispute one; farm and rider confirm each pickup | Disputes drop; households actually open it |
| 3 | Per-animal records: yield, health, calving | A farm owner asks "am I making money?" and the app answers |
| 4 | Android app on Play Store (wrap this PWA with Bubblewrap / TWA) | Sync is stable |

## Key decisions, and why
- **Offline first.** Signal is unreliable on rounds and at farms.
- **The register looks like paper.** Houses down the side, days across the top.
- **Nothing is filled in automatically.** Blank means "not recorded", ✕ means "no milk". Auto-filling would create bills nobody agreed to. "Mark the rest" fills only when the rider presses it, and can be undone.
- **The rate is stored on each day.** A price rise does not change old entries.
- **Plain web code, no framework.** Small, fast on cheap phones, easy to wrap for Android.

## Phase 2 sketch
- Backend: Supabase (Postgres with row-level security) is a good first choice.
- Tables: `users`, `links` (rider–household, farm–rider), `entries`, `payments`.
- Entries need `updated_by`, `updated_at` and a `status` (recorded / confirmed / disputed). Edits should be kept as history, not overwritten.
- Login: the three pages stay as they are. Only `accounts.js` changes, from this phone's storage to the server.
- Login will be the mobile number and a 6-digit PIN, already in the app. SMS codes are safer but cost money per message.
- Linking two different people (a farm owner and a separate rider) needs the server. Linking one person's own farm and round already works.

## Questions to ask your testers
1. Do riders want English, Urdu script or Roman Urdu?
2. Do they think in litres, pao or rupees?
3. Do households open the bill link, and do the differences get settled?
4. Is the ruled-page look easier than other apps they use?
5. Does the can figure match what is really left?

## Before a public launch

**For the pilot (2–3 riders), do first**
- [ ] Final web address, ideally your own domain. Changing it later empties every register.
- [x] Backup reminder, weekly.
- [x] Two open copies no longer overwrite each other.
- [ ] One full day on a real cheap Android phone, in sunlight, with no signal.
- [ ] Urdu approved by a native reader, and by a rider.

**For a public launch**
- [x] Online sharing between rider and home (opt-in).
- [ ] Farm link (planned for 11 January 2027).
- [ ] Verified phone numbers (SMS) and real PIN recovery, before marketing.
- [ ] History of every edit and deletion: who, when, old value. Bills are money.
- [ ] Closed months, so an old bill cannot change after it is paid.
- [ ] Row-level access rules, tested by trying to read another person's data.
- [x] Draft privacy policy in the app, and account deletion on the phone.
- [ ] A lawyer's advice on storing customers' names and numbers, and on the policy text (`LEGAL-BRIEF.md`).
- [ ] Bill links that cannot be altered. Today anyone could edit one.
- [ ] A Content Security Policy, and an outside security check (`SECURITY-BRIEF.md`).
- [ ] Error reports, so failures are seen without waiting for a complaint.
- [ ] Browser tests in the repository, run on every push.
- [ ] Move storage from localStorage to IndexedDB.
- [ ] A help number, and a one-minute video for each role.
- [ ] Decide on the MIT licence. It lets anyone copy and sell this code.

**Ready now:** billing rules and tests, offline use, both languages, light and dark, backup and restore, undo, and speed (100 houses with a year of records: 0.6 s per tap on a simulated slow phone).
