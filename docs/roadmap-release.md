# Pace roadmap release

This update stays on `design/neutral-apple-inspired` and keeps Lovable as the hosted backend. Apply the database migrations to the intended Lovable project before testing new database-backed features.

## Ready in the branch

| Area | Shipped in code |
| --- | --- |
| Planner | Day and week agendas, month calendar, separate deadline and planned-work entries, projected recurrence and local iCalendar import/export |
| Capture | Dashboard Quick Add with natural-language drafting, multi-task review, editable dates and courses, repeat options, and optional private saved captures |
| Daily planning | Time-budget suggestions without moving deadlines and a weekly workload forecast |
| Focus | Editable defaults, break interval guidance, start-to-in-progress task handoff, reliable restore and idempotent writes for new timers, course/task duration breakdowns |
| Resources | Course notes and links shared in Study Spaces. The private Knowledge Library is paused |
| Collaboration | Invite-only study spaces, expiring single-use invites, shared assignments and links, owner-managed access, and item status/editing |
| Browser notifications | Opt-in deadline summaries and focus alerts in the browser, plus a separate scheduled Web Push option |
| PWA | Installable icons and shell, public asset caching, and a reconnect screen. Private pages and API responses stay out of the service worker cache |
| Reliability | Transactional completion and skipping for recurring tasks after migration, one-pass weekly workload, and tests for parser and calendar behavior |

Quick Add uses Lovable AI when available and falls back to browser drafting. It asks for confirmation before inserting tasks and handles task lookup commands in the same place.

## Lovable setup

1. Confirm Lovable is previewing `design/neutral-apple-inspired`. Leave `main` and the Cloudflare migration branch in place.
2. In the intended Lovable Cloud database, ask Lovable to check the applied migrations and apply any missing repository migrations in order. New migrations are `0006_shared_study_spaces.sql` through `0011_browser_push_subscription_retry.sql`. Also verify `0002_multi_user_relationship_hardening.sql` and `0003_user_query_indexes.sql` were applied. Migration 0010 creates the private `pace-library` bucket and file policies. Leave the bucket private.
3. Publish only when the branch preview is verified, and review the existing site’s sign-in redirects when publishing. Quick Add requires no model key.

## Optional background browser delivery

In-browser deadline and focus alerts only need browser permission. Scheduled reminders also need the deployed `send-deadline-push` Edge Function and a job to run it. The function accepts public-key requests over GET. The schedule must POST with the private `x-pace-cron-secret` header. The function compares that value on every dispatch request.

1. Have Lovable deploy `supabase/functions/send-deadline-push/index.ts` with the repository settings. The public key endpoint is intentionally readable. Delivery requires the private cron secret.
2. Generate a VAPID key pair privately with `npx web-push generate-vapid-keys`, and a scheduler secret with `openssl rand -hex 32`. In Lovable secrets set `PACE_WEB_PUSH_PUBLIC_KEY`, `PACE_WEB_PUSH_PRIVATE_KEY`, `PACE_WEB_PUSH_CRON_SECRET`, and `PACE_WEB_PUSH_CONTACT` (a maintainer contact such as `mailto:admin@example.com`). Put secrets in Lovable’s secret manager. Store the cron secret for the scheduler in its secret manager or Supabase Vault.
3. Set up a scheduled POST to the project function every 15 minutes, keeping the secret in the scheduler. The job claims one notification per subscribed browser on days with a deadline, after 8 a.m. in the user's saved timezone. A recent push service error may mean the day's reminder is skipped.
4. In the published site, open **Settings → Browser notifications**. Enable reminders, run the test notification, and enable background reminders if desired. On iPhone and iPad, first install Pace to the home screen. Test with an actual deadline while Pace is closed, and verify turning reminders off stops delivery.

## Calendar and release verification

- Add new release notes at the top of `releases` in [pace-updates.ts](../src/lib/pace-updates.ts). Use the release date, a short title, and a few descriptions of what changed. Set a change’s `feature` to a key in `features` if there’s a screen readers can open. Add new tools to `features` and the relevant `featureGroups` section. Check **Updates** in the Lovable branch preview before publishing.
- In Canvas or Google Calendar, download an `.ics` file if your school or account allows it. In Pace, open **Calendar → Open .ics**. Events stay in a temporary overlay. Use Create task on an imported event to review a task draft. A Pace export can be imported into other calendars. Refreshing the page clears the overlay. Recurring events are expanded within the supported window and a bounded work limit. The calendar has no ongoing external account connection.
- Verify the published Lovable app with two test accounts. Create a private task with account A. In a separate browser profile, verify B cannot see the task. Create and join a study space, then revoke membership and confirm access disappears after refresh. Verify a single-use link cannot be used again.
- On your devices, verify sign-in restoration and password reset, then exercise focus start/pause/reload, a recurring task across a timezone boundary, planner drag/drop, display modes and browser zoom. Check desktop and installed Android/iOS. Use synthetic data for these tests.
- Live OAuth calendar synchronization requires a Google OAuth application with approved calendar scopes and an authorized account. Direct Canvas connection requires the institution’s permission and supported integration credentials. Native app-store packaging and a paid subscription model remain product decisions. The current PWA supports browser installation without store accounts.
- Model-backed assistant features require a provider suitable for the intended student audience. The existing browser-local alternative keeps capture and planning available without provider signup or data-sharing setup.
- Bulk resource storage and full offline workspace sync are separate architecture work. Hosting migration is paused.
