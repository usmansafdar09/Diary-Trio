# Turning on online sharing

Until `config.js` is filled in, the app works exactly as before and shows nothing about sharing.

## Once, in the Supabase dashboard
1. **SQL Editor** > New query. Paste all of `supabase/schema.sql` > **Run**.
2. **Authentication** > Sign In / Providers > **Phone**: enable it. Choose Twilio and type any placeholder values in its boxes. Turn **Confirm phone** off. No SMS is sent this way.
3. **Project Settings** > API Keys: copy the **Project URL** and the **publishable** key.

## In the app folder
4. Put both into `config.js`. Never put the secret key or the database password there.
5. `git add config.js`, commit and push. The publishable key is meant to be public.

## First test, with made-up names
6. Phone 1 (rider): sign up, add a house. Menu > **Online sharing** > PIN > Turn on. Khata > tap the house > **Share with this home**.
7. Phone 2 (home): sign up as a home. Menu > **Online sharing** > Turn on, then write the code.
8. Mark milk on phone 1. Within about a minute it shows on phone 2.
9. Phone 2: **I'm not home** > Send to my rider. Phone 1: Round > Requests from homes.

## If something goes wrong
| Message or sign | Do this |
|---|---|
| Not set up correctly yet | Step 2: "Confirm phone" is still on |
| Could not reach the internet, with signal | Check the URL and key; run step 1 again; see whether the project is paused |
| Already online with a different PIN | Delete that user under Authentication > Users, then turn sharing on again |

## Limits of this stage
- Phone numbers are not verified. Use it only with people you know.
- One phone per rider. Two phones with different registers would overwrite each other's shared copy.
- Online holds only shared houses (last three months). It is **not** a backup of the register.
- The farm link is not built yet.
