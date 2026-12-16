# Background reminders (delivery while Pace is closed)

Pace can notify an account even when no Pace tab is open. A scheduled database
job calls the `send-deadline-push` edge function every five minutes; the
function works out, per account and in that account's saved timezone, whether
anything is due to be sent.

## What gets sent

| Kind | When | Content |
| --- | --- | --- |
| `digest` | Once a day at the account's **digest hour** (default 07:00) | `1 planned · 2 due today · 1 overdue.` |
| `planned` | Once a day at the account's **plan check hour** (default 17:00) | What is still planned for today and open, up to three titles |
| `due` | Per task, once per local day, while its deadline is inside the next 24 hours | `Problem set 4 is due in 5 hours (8:00 PM).` |

Quiet hours: `planned` and `due` never arrive outside 08:00–23:00 in the
account's timezone. The digest fires at its configured hour even if that is
earlier. Nothing is sent for an empty day.

## Channels

1. **Web push** — every browser subscription on the account, in parallel.
   Subscriptions the push service reports as gone (404/410) are deleted.
2. **Email** — only when `email_fallback` is on and no device accepted the push.
   Sent through [Resend](https://resend.com) using `RESEND_API_KEY` and
   `PACE_EMAIL_FROM`.

`notification_log` is the dedupe ledger: `(user_id, dedupe_key, channel)` is the
primary key, and `pace_claim_reminder` inserts with `ON CONFLICT DO NOTHING` and
returns whether *this* caller won the row. That is what keeps a five-minute cron
— or two overlapping runs — from notifying twice. Rows older than 45 days are
deleted on every run.

## Setup

1. Apply `drizzle/migrations/0019_background_reminders.sql`.
2. Generate keys: `node scripts/generate-vapid-keys.mjs`.
3. Set the function secrets:

   ```sh
   supabase secrets set \
     PACE_WEB_PUSH_PUBLIC_KEY=... \
     PACE_WEB_PUSH_PRIVATE_KEY=... \
     PACE_WEB_PUSH_CONTACT=mailto:you@example.com \
     PACE_WEB_PUSH_CRON_SECRET=... \
     PACE_APP_URL=https://paces.lovable.app \
     RESEND_API_KEY=... \
     PACE_EMAIL_FROM="Pace <reminders@yourdomain.com>"
   ```

   `RESEND_API_KEY` and `PACE_EMAIL_FROM` are optional; without them the worker
   skips email and only pushes.
4. Deploy: `supabase functions deploy send-deadline-push --project-ref hghnknmgfwcaylgggfgg`
   (`verify_jwt = false` is already set in `supabase/config.toml`; the function
   authenticates the caller with the `x-pace-cron-secret` header).
5. Schedule it: run `scripts/schedule-reminders.sql` in the SQL editor.
6. In the app: Settings → Browser notifications → **Enable on this device**.

## Verifying

- `GET /functions/v1/send-deadline-push` returns the public key once configured,
  and `503` while the deployment is missing secrets — the settings panel shows
  "Background delivery is awaiting setup" in that case.
- `POST` with the right `x-pace-cron-secret` returns
  `{ pushed, mailed, skipped, expired, at }`.
- `select * from notification_log order by sent_at desc limit 20;` shows what was
  actually delivered, and to which channel.

## Testing a reminder without waiting

Set the account's digest hour to the current local hour, give the account a task
planned for today, and run the `net.http_post` from
`scripts/schedule-reminders.sql` by hand (or wait up to five minutes).
