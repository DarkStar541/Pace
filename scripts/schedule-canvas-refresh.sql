-- Run once in the Pace Lovable SQL editor after applying 0018_canvas_scheduler.
-- Running it again updates the job of the same name.
create extension if not exists pg_cron;
create extension if not exists pg_net;

select cron.schedule('pace-canvas-refresh', '5 * * * *', $job$
  delete from pace_private.canvas_job_tickets where expires_at <= now();
  with ticket as (
    insert into pace_private.canvas_job_tickets default values returning id
  )
  select net.http_post(
    url := 'https://paces.lovable.app/api/jobs/canvas-sync',
    headers := jsonb_build_object('x-pace-canvas-job', id::text),
    timeout_milliseconds := 45000
  )
  from ticket;
$job$) as canvas_refresh_job_id;
