-- Schedules the background reminder worker.
--
-- Run this once in the Supabase SQL editor for project hghnknmgfwcaylgggfgg
-- AFTER deploying the function and setting its secrets:
--
--   supabase functions deploy send-deadline-push --project-ref hghnknmgfwcaylgggfgg
--
-- Reminders only reach a closed tab because this job keeps calling the worker.
-- Without it, nothing is sent while the site is closed.

create extension if not exists pg_cron;
create extension if not exists pg_net;

-- 1. Store the shared secret once. Use the value of PACE_WEB_PUSH_CRON_SECRET
--    you gave the function. Re-running this line with the same name fails on
--    purpose rather than silently keeping an old secret.
select vault.create_secret(
  '<PACE_WEB_PUSH_CRON_SECRET>',
  'pace_cron_secret',
  'Pace background reminder cron secret'
);

-- 2. Run every five minutes. The worker itself decides, per account and in that
--    account's timezone, whether anything is due to be sent.
select cron.schedule(
  'pace-reminders',
  '*/5 * * * *',
  $$
  select net.http_post(
    url := 'https://hghnknmgfwcaylgggfgg.supabase.co/functions/v1/send-deadline-push',
    headers := jsonb_build_object(
      'content-type', 'application/json',
      'x-pace-cron-secret', (
        select decrypted_secret from vault.decrypted_secrets where name = 'pace_cron_secret'
      )
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 25000
  );
  $$
);

-- Check it:
--   select jobname, schedule, active from cron.job where jobname = 'pace-reminders';
--   select status, return_message, start_time from cron.job_run_details order by start_time desc limit 5;
--
-- Remove it:
--   select cron.unschedule('pace-reminders');
