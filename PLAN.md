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
| **1 (this build)** | All three registers, each on its own phone, offline | 2–3 riders use it for a full month and their totals match paper |
| 2 | Sync and linking: rider adds a house, household sees the same entries and can dispute one; farm and rider confirm each pickup | Disputes drop; households actually open it |
| 3 | Farm costs: feed, fodder, medicine, labour, per-animal yield, cost per litre | A farm owner asks "am I making money?" and the app answers |
| 4 | Android app on Play Store (wrap this PWA with Bubblewrap / TWA) | Sync is stable |

## Key decisions, and why
- **Offline first.** Signal is unreliable on rounds and at farms.
- **The register looks like paper.** Houses down the side, days across the top.
- **Nothing is filled in automatically.** Blank means "not recorded", ✕ means "no milk". Auto-filling would create bills nobody agreed to.
- **The rate is stored on each day.** A price rise does not change old entries.
- **Plain web code, no framework.** Small, fast on cheap phones, easy to wrap for Android.

## Phase 2 sketch
- Backend: Supabase (Postgres with row-level security) is a good first choice.
- Tables: `users`, `links` (rider–household, farm–rider), `entries`, `payments`.
- Entries need `updated_by`, `updated_at` and a `status` (recorded / confirmed / disputed). Edits should be kept as history, not overwritten.
- Login: SMS codes cost money per message, so compare with an invite code plus PIN.

## Questions to ask your testers
1. Do riders want English, Urdu script or Roman Urdu?
2. Are quantities ever in pao or in rupees ("Rs 100 ka doodh") instead of litres?
3. Morning and evening deliveries to the same house?
4. Do houses pay in advance or in part?
5. Does the rate differ for buffalo and cow milk in one house? (Phase 1 allows one rate per house; a second customer entry works as a stopgap.)
