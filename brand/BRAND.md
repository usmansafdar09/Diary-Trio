# Dairy Trio brand guide

Dairy Trio is one milk register for the three people who share the same milk: the farm that produces it, the rider who delivers it, and the home that buys it. It replaces a paper notebook, so the brand looks like that notebook: a cloth cover, ruled lines, a red margin and numbers in blue ballpoint.

The person reading is often outdoors, on a small phone, and may read Urdu more easily than English. Clear beats clever, every time.

## Rules to follow first

- Speak to one person per piece. Choose `cover-rider`, `cover-farm` or `cover-home` to match, and say who it is for in the footer.
- One headline, one piece of the real register, one logo. Nothing else.
- Show the product through its own parts: `RegisterRow`, `MonthGrid`, `BillCompare`, `MilkCan` or a screenshot in `PhoneFrame`.
- Use `ink` only for things a person wrote. Use `no-milk` only for missed or different days, always with a cross, question mark or word.
- Never publish a real customer's name, address, phone number or bill.

## The idea in one line

Three people, one true amount. The logo says it with a can, a bottle and a glass at the same level, and that level line may return in artwork: one straight, open line crossing everything.

## Colour

| Audience | Cover | Where |
|---|---|---|
| Rider, and the brand itself | `cover-rider` | Default for everything |
| Farm owner | `cover-farm` | Farm posts and pages only |
| Home | `cover-home` | Home posts and pages only |

- Covers are flat, full-width fields with `on-cover` text. No gradients, no transparency.
- Pages are `paper` with `rule` lines and one `margin` line. `highlight` marks the single row or day the piece is about.
- The three covers appear together only where all three users are introduced, as in `WideCover`.
- About half cover, half paper is the usual balance. A full cover suits a single short question.

## Type

- **Anek Latin** for English and all numbers: 750 for headlines, 600 to 700 for labels, 500 for reading.
- **Noto Nastaliq Urdu** for Urdu, the style people in Pakistan read every day. Give it room: line height 1.7 for a one-line headline, 2 or more when lines stack.
- Headlines are sentence case, left aligned in English, right aligned or centred in Urdu.
- Write numbers in Latin digits in both languages: 2, not ۲.
- On a 1080 px canvas nothing is smaller than 30 px.

## Layout

- Side margin is `post-margin` on social posts and `space-4` in the app.
- Paper has square corners (`radius-none`). Only things you tap are rounded.
- No shadows. Depth comes from cover against paper.
- Urdu layouts mirror, with the margin line on the right. Calendars and the logo do not mirror.

## Imagery

- First choice: the register itself, or a real app screen from the Screens group.
- Photographs, when you have them: riders with cans on the bike, hands and a doorstep, buffalo at the farm, early morning light. Real places in Pakistan, taken with permission.
- Avoid stock photos of glass bottles, splashing milk, Western farms, black-and-white cows and smiling models.
- Keep text off photographs. Put it on a cover band above or below.

## Icons

- The app's own line icons, 24 px grid, 2 px stroke, round ends. They are in the Icons group.
- Rider is a motorbike, farm is a milk bottle, home is a house. Keep those meanings.
- No emoji in artwork. One in a caption is fine.

## Motion

- Rising milk is the only thing that moves on its own: see `Motion`.
- Videos open or close with the logo animation, never both.
- Keep movement slow enough to follow, and let people who turn off animation see the finished picture.
