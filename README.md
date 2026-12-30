![Dairy Trio](icons/logo-full.png)

# Dairy Trio

One milk register for the farm that produces the milk, the rider who delivers it and the home that buys it.
English and Urdu, works offline. **Status: pilot build.**

## The system

Three people share the same milk, but each keeps a separate record, or none. The app is not three small apps.
It is one system with three views, and its job is to keep those records in agreement.

```mermaid
flowchart LR
  F[Farm] -- milk --> R[Rider] -- milk --> H[Home]
  H -- money --> R -- money --> F
  R -. bill link .-> H
  H -. days that differ .-> R
```

**Boundary.** Inside: litres, rates, payments, costs. Outside for now: milk quality, animal health, route maps, online payment.

### Stocks and flows

A stock is something that builds up. Every main screen shows one.

| Stock | Flows in | Flows out | Where you see it |
|---|---|---|---|
| Milk at the farm | Morning and evening milking | Sales, home, calves, spoiled | Farm: Milking |
| Milk in the can | Loaded from farms | Given to houses | Rider: Round |
| Money owed by a home | Litres x that day's rate | Payments | Rider: Khata, Home: Bill |
| Money owed to a farm | Loads x rate | Payments | Khata on both sides |
| Trust | Records that match | Surprises at month end | Home: Bill comparison |

### Feedback loops

- **Correcting loop, the reason the app exists.** The rider sends a bill, the home sees only the days that differ, they settle them, and the next bill has fewer. On paper this happens once a month from memory, so small errors pile up.
- **Correcting loop, the can.** Loaded minus given should match what is left in the real can. If it does not, something was missed today, while people still remember.
- **Growing loop.** Matching records build trust, more homes keep their own log, and more errors are caught early.
- **Loop to watch.** Extra work per house leads to skipped marks, wrong bills and a return to paper. So one house is one tap.

### Delays and leverage

The harm comes from delay: a missed day is found weeks later. The strongest place to act is not a nicer bill, it is shortening
the time between the milk arriving and both sides recording it. The "?" on unwritten days in the calendar and the bill link do that now. Online sharing does it fully.

### Rules that must always hold

| Rule | Why | Where |
|---|---|---|
| Only a person's action writes an entry | Nobody pays for a guess | `js/app.js`, `change()` |
| Each entry keeps its own rate | A price rise must not alter old bills | `js/core.js`, `statement()` |
| Blank is not zero | "Not written" and "no milk" are different facts | `js/core.js`, `unmarkedDays()` |
| Farm milk to your own round is one event with one id | It is never counted twice or owed to yourself | `js/core.js`, `sendOwn()` |
| Data from a link or file is rebuilt, never trusted | Anyone can make a link | `js/core.js`, `cleanBill()`, `normalise()` |

## How the app is built

```mermaid
flowchart TD
  U[Tap] --> A[js/app.js: screens]
  A -->|change| S[(One state object)]
  S --> C[js/core.js: litres, bills, profit]
  C --> A
  S -->|save| P[js/accounts.js: this phone]
  A --> W[bill link, picture, Excel]
```

One loop: a tap changes the state, the state is saved, the screen is drawn again from the state. Totals are always calculated, never stored, so they cannot disagree with the entries.

| Part | Job | Why it is separate |
|---|---|---|
| `js/core.js` | Dates, bills, farm balance, combined profit | No screens or storage, so it can be tested and later reused on a server |
| `js/app.js` | Screens, navigation, undo | The only file that touches the page |
| `js/accounts.js` | People, PINs, saving | A server login should replace this file, not the screens |
| `js/bill-image.js` | Bill as a picture | Works without a server |
| `js/i18n.js` | English and Urdu text | Translators touch only this |
| `js/demo.js` | Sample data | Shows the app without real customers |
| `index.html`, `css/styles.css` | Shell, loading screen, look | |
| `sw.js`, `manifest.webmanifest` | Offline use and installing | On a weak signal it opens the saved copy after 3 seconds, and updates behind the scenes |
| `tests/` | `node --test tests/core.test.js` | Wrong bills would lose trust quickly |
| `brand/` | Logos, posts and video | Not used by the app |

### What is stored on the phone

| Key | Holds |
|---|---|
| `dairytrio.people` | Accounts: name, number, roles, hashed PIN |
| `dairytrio.data.<id>` | One person's registers for all their roles |
| `dairytrio.session`, `.lang`, `.look` | Who is logged in, language, light or dark |

Inside a person's data, a delivery is stored under `house|date|shift|milk` as `{ qty, rate }`.
100 houses for one year is about 1.7 MB. Browsers usually allow about 5 MB, so a large round has two to three years before it must move to a bigger store.

## Accounts and links

| Page | Address | Colour |
|---|---|---|
| Farm | `/#farm` | Green |
| Rider | `/#rider` | Red |
| Home | `/#home` | Blue |

The mobile number is the person. Using the same number and PIN on a second page joins the two registers under one login, with a switch at the top.
With farm and round joined, "Send to my round" writes the milk on both sides once, and "Both" shows one profit.

PINs are 6 digits. Accounts made earlier with 4 digits still open, and are then asked for a new PIN. It can also be changed in **Menu → Change PIN**.

**What the PIN does not do.** It keeps other people using the phone out of your screens. The data is not encrypted, and "Forgot PIN" only asks for
the number, because there is no server to send a code. An account opens on another phone with the same number and PIN.

## Run it

- **On a computer:** `python -m http.server 8000`, then open http://localhost:8000. Add `?demo` for sample data that is never saved.
- **On phones:** the app needs an HTTPS address. Put this folder on GitHub Pages or Netlify, open the link in Chrome on Android, then menu → **Add to Home screen**. After the first open it works without internet.
- **Choose the final web address before real testing.** Data belongs to the address, so moving to a new one starts with an empty register.

## Two open copies, and backups

**Two open copies** (a browser tab and the installed app, for example) share one register. Saving used to replace the whole register, so the older copy could wipe the newer one's marks. Now each copy remembers what it last saw. Before writing, it combines its own changes with anything written since (`merge` in `js/core.js`). *Why:* a lost mark means a wrong bill. If both copies change the very same mark, the latest save wins. Undo takes back only your own action. This does not sync two phones.

**Automatic backup:** while a person is signed in online, the app saves the whole register there by itself: at the first change of the day, then at most every 15 minutes, and when the app is put away. One copy is kept for each day, the newest 30 in all. It works only while the app is open, because phones do not let a web app run on its own.

- **What a copy holds:** the person's name, number and roles, which homes' links were sent, and every register. Never the PIN.
- **Encrypted in the database:** the copies and the messages homes send to riders are stored encrypted, and sign-in numbers are kept only as a code made with a secret key. *Why the database holds the key and not the PIN:* a 6-digit PIN is quickly guessed by a computer, and a forgotten one would lose the records for good.
- **New phone, or cleared browser:** log in with the same number and PIN, and the newest copy comes back. Signing up again with that number finds it too; if the PIN is different, the app asks for the old one.
- **Records on both phones:** the app asks before adding the older ones. *Why:* only the person knows if they belong together.
- **Two phones on one account** keep separate copies, so neither overwrites the other. They are not kept in step with each other.
- **Menu → Online backups** lists the copies, saves one now, or brings one back with Undo. An empty register is never saved, so it cannot become the newest copy.

**Reminders:** a bar appears if the register is not being saved online, or if the last copy is 3 days old (7 for a file, where online is not used). "Later" hides it until the next day.

## Small screens

On phones, a date field takes a full row, and each milk line in the house form has its own box. Choice buttons, titles and long amounts wrap instead of being cut off. *Why:* phones draw date fields at different widths, and many people set large text. Checked in Chrome's engine at 320 to 393 px; an iPhone still needs a real-device check.

## Bill link (switched off)

The WhatsApp bill is one send: the bill picture with the written details as its caption. *Why share and not a chat link:* a `wa.me` link cannot carry a picture, so the rider picks the home in the share list. Where a browser cannot share files, the picture is saved and the chat opens with the text. The day-by-day compare link is built but not sent: set `BILL_LINK` to `true` in `js/app.js` to bring it back. Links that were already sent still open. *Why a switch and not deleted code:* it is wanted again later.

## Kg or litres

Menu, **Show milk in**. Many customers buy "a kilo" and mean a litre, so the choice changes only the words (screens, bill, bill picture, Excel). No number is converted and nothing stored changes. Strictly, 1 litre of milk weighs about 1.03 kg. The choice is kept per phone.

## Calendars

- **Home:** two pages, Month and Bill. Tapping an empty day writes the usual milk; tapping a written day opens it to change the amount or write "No milk".
- **Rider:** Round opens on the same calendar. ✓ means every home is written, a number is how many homes are left. Tapping a day lists that shift's homes, with the other shift's homes in a closed list below, and **See the whole month** goes back to the calendar, and one button gives the usual milk to all homes still unwritten in that shift. Homes that are away or not due are left out. Morning and Evening appear only if the rider uses both; when one is finished, a button leads to the homes left in the other, because the ✓ needs both. Milk given in the other shift counts as that home's milk for the day (`writtenIn()` in `js/core.js`), so it is not asked for or billed twice. Tapping a home's name can move it to the other shift for good.
- **Menu on the home page** does not offer to add a farm or a round. *Why:* people buying milk at home do not need them.

## When loaded milk is not written

Riders start mid-month or skip it. Milk given beyond what was loaded that day is valued at the usual farm rate and marked "about" in Khata (`riderMonth()` in `js/core.js`). With no farm rate at all, no profit is shown. The can shows only "Given today" until a load is written. *Why:* sales with no purchase behind them would look like pure profit.

## Removing a house

Houses > the house > **Remove this house**. It deletes the house, its milk and its payments, with Undo, and offers to stop the milk and keep the record instead. A home with its own account keeps it and what it already received; the connection ends about a minute later, or when there is signal.

## Not at home

- **Rider:** the first time Round is opened each day, a pop-up lists the houses marked away. For each, **Still away** or **Back, deliver** (which ends the absence yesterday, with Undo). A line on Round opens it again.
- **Home:** **I'm not home** asks for the days, then **Do not bring milk** or **Leave it somewhere** with a place such as the reception. A home joined to its rider sends it in the app; any home can send it on WhatsApp.
- **Milk left elsewhere:** once the rider accepts, the home stays on the round and "Leave at: Reception" shows under its name on those days. The rider can also write the place in the house form. *Why one set of dates:* a home is either away with no milk or away with a place to leave it, so the two can never disagree (`isAway()` and `dropAt()` in `js/core.js`).

## Prices
The seller sets any price. A rider who buys sees the average buying rate, selling rate and margin per litre in Khata; a farm sees selling rate against cost per litre on Costs. A price below the floor (cost per litre for a farm, the last rate paid to a farm otherwise) is pointed out on the house and sale forms. *Why warn and not block:* a seller may have a reason, such as a relative or a late payer. Homes never receive buying rates or costs.

## Privacy and deleting

- The privacy policy is inside the app (Menu, and the sign-up screen) in English and Urdu. If the app starts sending data anywhere, change the policy first.
- **Delete account** asks for the PIN, offers a backup, and removes that account's records from this phone, including the pre-account register it took over, and the online account with its backups. It cannot reach other phones, backup files or messages already sent.

## Online sharing

`js/config.js` holds the two settings and `js/cloud.js` does the talking.

- **How a home connects:** signing up or logging in also signs in online, with the PIN just typed. The rider sends a WhatsApp link (offered after adding a house, in Khata, and under the monthly bill of a home that has not joined). The home taps it, signs up, and is connected. The rider's marks then fill the home's calendar in green; the home's own marks are blue, and a red box is a day that differs. They are worked out by `homeDays()` in `js/core.js` and never saved as the home's own.
- **What goes online, and when:** the number and scrambled PIN at sign-up or login, and the daily backup, which only that login can open. A home can see its record only after its link is sent. **Stop sharing** also keeps the link out of later bills.
- **Why a link and not matching by number:** the link goes to the home's own WhatsApp. The rider sees "Home has joined" and can stop it.
- **Why the rider's phone stays in charge:** he is the person at the door. Online holds a copy of each shared house that only he can write. A home can read it and send requests; nothing changes until he accepts.
- **Why a whole copy and not single entries:** edits, undo and days without signal all come out right by sending the latest copy again.
- **Why no Supabase library:** a few plain web requests keep the app small and able to open offline.

## Notifications
A home with online sharing can ask to be told when the rider writes today's milk. A database job runs each minute and sends only when the total has stayed the same for two minutes, so an undone tap tells nobody. A send that fails is tried up to five times. *Why the server sends:* the home's app is usually closed.

## Watchdog

`.github/workflows/watchdog.yml` checks the website and database daily and fails loudly if either is down.
**Why:** free Supabase projects can pause when unused, and testers may not report an outage. It does not check that entries are correct; that is what testers and the paper register are for.

## Tell testers

- Remember the number and PIN. They bring the records back on a new phone, so do not use an easy PIN like 123456.
- Open the app with internet at least once a day, so that day is saved. If a bar says it is not saved online, tap **Turn on**.
- Use the app in one place: the installed app or a Chrome tab, not both at once.
- Keep the paper register alongside for the first month.

## Changing the code

- After editing files, raise `CACHE` in `sw.js` (v30 → v31).
- Dates are local, never UTC. Otherwise an early delivery in Pakistan lands on the previous day.
- Everything typed by a person goes through `esc()` before it reaches the page, and through `csvCell()` before Excel.
- Data from version 1 is converted by the first account made on the phone, and the old copy is kept.

## Logo and loading screen

`icons/logo.svg` shows the farm's can, the rider's bottle and the home's glass, all cut by one line: three people, one true amount.
One colour: `#7a1f2b` on light, white on dark. `icons/logo-full.png` has the name beside it.
On loading, milk rises in each of the three until they stand at the same level. It takes about four seconds, plays once per visit, and a tap skips it.
