#!/usr/bin/env bash
# Run only against a disposable PostgreSQL database.
set -euo pipefail
if [[ ${PGDATABASE:-} != pace_roadmap_test ]]; then
  echo "Set PGDATABASE to the disposable pace_roadmap_test database." >&2
  exit 2
fi
cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.."
psql -X -q -v ON_ERROR_STOP=1 <<'SQL'
CREATE SCHEMA auth;
CREATE TABLE auth.users(id uuid PRIMARY KEY, email text, raw_user_meta_data jsonb);
CREATE ROLE service_role BYPASSRLS;
CREATE ROLE authenticated;
CREATE ROLE anon;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE SQL STABLE AS $$ SELECT nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
GRANT USAGE ON SCHEMA auth TO authenticated, service_role, anon;
CREATE SCHEMA storage;
GRANT USAGE ON SCHEMA storage TO authenticated;
CREATE TABLE storage.buckets (id text primary key, name text, public boolean, file_size_limit integer, allowed_mime_types text[]);
CREATE TABLE storage.objects (bucket_id text, name text);
ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, DELETE ON storage.objects TO authenticated;
CREATE FUNCTION storage.foldername(text) RETURNS text[] LANGUAGE sql IMMUTABLE AS $$ SELECT string_to_array($1, '/') $$;
SQL
for migration in drizzle/migrations/0*.sql; do psql -X -q -v ON_ERROR_STOP=1 -f "$migration"; done
psql -X -q -v ON_ERROR_STOP=1 <<'SQL'
INSERT INTO auth.users VALUES
 ('00000000-0000-0000-0000-000000000101','owner@example.invalid',NULL),
 ('00000000-0000-0000-0000-000000000102','guest@example.invalid',NULL),
 ('00000000-0000-0000-0000-000000000103','outsider@example.invalid',NULL);
INSERT INTO auth.users
  SELECT ('00000000-0000-0000-0000-000000000' || n)::uuid, 'fixture-' || n || '@example.invalid', NULL
  FROM generate_series(104,107) n;
INSERT INTO pace_private.canvas_job_tickets(id, expires_at) VALUES
  ('6da084c8-f2c0-4cfb-9108-a8d16fc87564', now() + interval '5 minutes'),
  ('d46d76d7-a984-4ceb-a843-2f532e558d4c', now() - interval '1 minute');
SET ROLE service_role;
DO $$ BEGIN
  IF NOT public.pace_consume_canvas_job('6da084c8-f2c0-4cfb-9108-a8d16fc87564') THEN
    RAISE EXCEPTION 'Canvas scheduler rejected a fresh ticket';
  END IF;
  IF public.pace_consume_canvas_job('6da084c8-f2c0-4cfb-9108-a8d16fc87564')
     OR public.pace_consume_canvas_job('d46d76d7-a984-4ceb-a843-2f532e558d4c') THEN
    RAISE EXCEPTION 'Canvas scheduler accepted a reused or expired ticket';
  END IF;
END $$;
SET ROLE authenticated;
SET request.jwt.claim.sub = '00000000-0000-0000-0000-000000000101';
DO $$ BEGIN
  IF has_function_privilege(current_user, 'public.pace_consume_canvas_job(uuid)', 'EXECUTE')
     OR has_function_privilege('anon', 'public.pace_consume_canvas_job(uuid)', 'EXECUTE')
     OR has_schema_privilege(current_user, 'pace_private', 'USAGE')
     OR has_schema_privilege('anon', 'pace_private', 'USAGE') THEN
    RAISE EXCEPTION 'Canvas scheduler tickets are accessible to app users';
  END IF;
END $$;
UPDATE public.profiles
SET theme = 'dark', appearance = '{"preset":"midnight","colors":{"light":{},"dark":{"primary":"#b5a3ff"}},"radius":"round","cards":"raised","density":"compact","sidebar":"tinted","contrast":"high"}'
WHERE id = auth.uid();
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE theme='dark' AND appearance->>'preset'='midnight') THEN
    RAISE EXCEPTION 'Appearance was not stored for the signed-in user';
  END IF;
  BEGIN
    UPDATE public.profiles SET appearance = jsonb_set(appearance,'{colors,dark,primary}','"url(example)"');
    RAISE EXCEPTION 'Appearance accepted a value other than a hex color';
  EXCEPTION WHEN check_violation THEN NULL; END;
  BEGIN
    UPDATE public.profiles SET appearance = jsonb_set(appearance,'{density}','"unknown"');
    RAISE EXCEPTION 'Appearance accepted an unknown density';
  EXCEPTION WHEN check_violation THEN NULL; END;
END $$;
SELECT public.pace_submit_feedback('00000000-0000-4000-8000-000000000500','bug',' Calendar issue ','The date jumps twice.');
SELECT public.pace_submit_feedback('00000000-0000-4000-8000-000000000500','bug','Calendar issue','The date jumps twice.');
DO $$ BEGIN
  BEGIN
    PERFORM public.pace_submit_feedback(gen_random_uuid(),'invalid','Good title','Valid description');
    RAISE EXCEPTION 'Feedback allowed an invalid category';
  EXCEPTION WHEN check_violation THEN NULL; END;
  BEGIN
    PERFORM public.pace_submit_feedback(gen_random_uuid(),'feature','  ','Valid description');
    RAISE EXCEPTION 'Feedback accepted a blank title';
  EXCEPTION WHEN check_violation THEN NULL; END;
END $$;
SELECT public.pace_create_space('Biology') AS space \gset
SELECT public.pace_invite_to_space(:'space') AS invite \gset
SELECT set_config('test.space', :'space', false), set_config('test.invite', :'invite', false);
INSERT INTO public.courses(id,name) VALUES ('00000000-0000-0000-0000-000000000200','Private course');
INSERT INTO public.library_entries(course_id,title) VALUES ('00000000-0000-0000-0000-000000000200','Private resource');
INSERT INTO public.capture_inbox(text) VALUES ('Private capture');
INSERT INTO public.study_items(space_id,kind,title) VALUES (:'space','task','Shared project');
INSERT INTO public.tasks(id,title,recurrence,due_at,planned_date)
 VALUES ('00000000-0000-0000-0000-000000000300','Repeated project','weekly','2026-12-07T14:00Z','2026-12-07');
SELECT public.pace_set_task_completion('00000000-0000-0000-0000-000000000300',true,true,'2026-12-08T14:00Z','2026-12-08');
SELECT public.pace_set_task_completion('00000000-0000-0000-0000-000000000300',true,true,'2026-12-08T14:00Z','2026-12-08');
INSERT INTO public.browser_push_subscriptions(endpoint,p256dh,auth_key)
 VALUES ('https://fcm.googleapis.com/fcm/send/fake',repeat('A',87),repeat('A',22))
 ON CONFLICT (user_id, endpoint) DO NOTHING;
INSERT INTO public.browser_push_subscriptions(endpoint,p256dh,auth_key)
 VALUES ('https://fcm.googleapis.com/fcm/send/fake',repeat('A',87),repeat('A',22))
 ON CONFLICT (user_id, endpoint) DO NOTHING;
INSERT INTO storage.objects VALUES ('pace-library',auth.uid()::text||'/private-object');
DO $$ BEGIN
  IF (SELECT count(*) FROM public.tasks) <> 2 THEN RAISE EXCEPTION 'Repeated completion generated the wrong number of tasks'; END IF;
END $$;
SET request.jwt.claim.sub = '00000000-0000-0000-0000-000000000102';
UPDATE public.profiles SET display_name = '  Physics Guest  ' WHERE id = auth.uid();
DO $$ BEGIN
  IF EXISTS (SELECT * FROM study_spaces) OR EXISTS (SELECT * FROM study_items) THEN
    RAISE EXCEPTION 'Nonmember can read shared items';
  END IF;
  IF EXISTS (SELECT * FROM library_entries) OR EXISTS (SELECT * FROM capture_inbox)
       OR EXISTS (SELECT * FROM storage.objects) OR EXISTS (SELECT endpoint FROM browser_push_subscriptions) THEN
    RAISE EXCEPTION 'User can read another workspace';
  END IF;
  BEGIN
    INSERT INTO library_entries(course_id,title) VALUES ('00000000-0000-0000-0000-000000000200','Wrong owner');
    RAISE EXCEPTION 'Foreign course accepted';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
SELECT public.pace_join_space(:'invite');
UPDATE public.study_items SET done=true WHERE space_id=:'space';
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM public.pace_study_member_names(current_setting('test.space')::uuid)) THEN
    RAISE EXCEPTION 'A non-owner can read the member-name list';
  END IF;
  IF NOT EXISTS (SELECT * FROM study_items WHERE done) THEN RAISE EXCEPTION 'Member update failed'; END IF;
  BEGIN
    UPDATE study_items SET title = 'Wrong author';
    RAISE EXCEPTION 'Member edited another user''s title';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
SET request.jwt.claim.sub = '00000000-0000-0000-0000-000000000103';
DO $$ BEGIN
  BEGIN
    PERFORM public.pace_join_space(current_setting('test.invite')::uuid);
    RAISE EXCEPTION 'Invite could be reused';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM <> 'This invite is invalid or expired' THEN RAISE; END IF;
  END;
  IF EXISTS (SELECT * FROM study_items) THEN RAISE EXCEPTION 'Nonmember can read after join'; END IF;
  IF EXISTS (SELECT 1 FROM public.pace_study_member_names(current_setting('test.space')::uuid)) THEN
    RAISE EXCEPTION 'An outsider can read the member-name list';
  END IF;
END $$;
SET request.jwt.claim.sub = '00000000-0000-0000-0000-000000000101';
DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.pace_study_member_names(current_setting('test.space')::uuid)
    WHERE user_id = '00000000-0000-0000-0000-000000000102' AND display_name = 'Physics Guest'
  ) THEN
    RAISE EXCEPTION 'The owner cannot read the joined member''s display name';
  END IF;
  IF EXISTS (SELECT 1 FROM public.profiles WHERE id <> auth.uid()) THEN
    RAISE EXCEPTION 'The owner can read another user''s profile directly';
  END IF;
END $$;
SELECT public.pace_remove_space_member(:'space', '00000000-0000-0000-0000-000000000102');
DO $$ BEGIN
  IF EXISTS (
    SELECT 1 FROM public.pace_study_member_names(current_setting('test.space')::uuid)
    WHERE user_id = '00000000-0000-0000-0000-000000000102'
  ) THEN
    RAISE EXCEPTION 'The owner can still see a removed member';
  END IF;
END $$;
SET request.jwt.claim.sub = '00000000-0000-0000-0000-000000000102';
DO $$ BEGIN
  IF EXISTS (SELECT * FROM study_items) THEN RAISE EXCEPTION 'Former member can read shared items'; END IF;
END $$;
SET request.jwt.claim.sub = '00000000-0000-0000-0000-000000000101';
-- Import twice, with a local change between imports.
DO $$ DECLARE
  course jsonb := '{"id":"9007199254740993","name":"Canvas Physics","code":"PHY"}';
  assignment jsonb := '[{"id":"42","title":"Lab report","dueAt":"2026-12-10T23:00:00.000Z"}]';
BEGIN
  IF public.pace_import_canvas_course('school.instructure.com',course,assignment,
      '00000000-0000-0000-0000-000000000200') <> 1 THEN
    RAISE EXCEPTION 'Canvas import failed to link a course';
  END IF;
  UPDATE public.tasks SET title='My lab report', status='done' WHERE canvas_ref IS NOT NULL;
  IF public.pace_import_canvas_course('school.instructure.com',course,assignment) <> 0 THEN
    RAISE EXCEPTION 'Canvas import duplicated an assignment';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.tasks WHERE title='My lab report' AND status='done'
        AND due_at='2026-12-10T23:00:00Z' AND course_id='00000000-0000-0000-0000-000000000200') THEN
    RAISE EXCEPTION 'Reimport changed an existing assignment or linked course';
  END IF;
  BEGIN
    PERFORM public.pace_import_canvas_course('school.instructure.com','{"id":"5","name":"Bad course"}',
      '[{"id":"4","title":"Bad date","dueAt":"2026-02-30T00:00:00Z"}]');
    RAISE EXCEPTION 'Impossible date was accepted';
  EXCEPTION WHEN datetime_field_overflow THEN NULL; END;
  IF EXISTS (SELECT 1 FROM public.courses WHERE name='Bad course') THEN
    RAISE EXCEPTION 'Failed import wrote part of the course';
  END IF;
END $$;
SET request.jwt.claim.sub = '00000000-0000-0000-0000-000000000102';
DO $$ DECLARE
  course jsonb := '{"id":"9007199254740993","name":"Canvas Physics"}';
  assignment jsonb := '[{"id":"42","title":"Lab report"}]';
BEGIN
  IF EXISTS (SELECT 1 FROM public.tasks WHERE canvas_ref IS NOT NULL) THEN
    RAISE EXCEPTION 'Canvas import is exposed across users';
  END IF;
  BEGIN
    PERFORM public.pace_import_canvas_course('school.instructure.com',course,assignment,
      '00000000-0000-0000-0000-000000000200');
    RAISE EXCEPTION 'Canvas import accepted another user''s course';
  EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
  IF public.pace_import_canvas_course('school.instructure.com',course,assignment) <> 1 THEN
    RAISE EXCEPTION 'Canvas IDs collide across accounts';
  END IF;
  BEGIN
    PERFORM public.pace_consume_canvas_quota(auth.uid());
    RAISE EXCEPTION 'Authenticated user can manipulate the Canvas quota';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
DO $$ BEGIN
  BEGIN
    PERFORM encrypted_token FROM public.canvas_connections;
    RAISE EXCEPTION 'Authenticated user can read Canvas credentials';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN
    PERFORM public.pace_claim_canvas_refresh('https://school.instructure.com');
    RAISE EXCEPTION 'Authenticated user can claim a Canvas refresh';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN
    PERFORM public.pace_consume_cloud_quick_add_quota(auth.uid());
    RAISE EXCEPTION 'Authenticated user can manipulate the cloud AI quota';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
RESET ROLE;
SET ROLE authenticated;
SET request.jwt.claim.sub = '00000000-0000-0000-0000-000000000102';
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM public.profiles WHERE appearance IS NOT NULL) THEN
    RAISE EXCEPTION 'Another account can read saved appearance';
  END IF;
  UPDATE public.profiles SET appearance = null WHERE id = '00000000-0000-0000-0000-000000000101';
  IF FOUND THEN RAISE EXCEPTION 'Another account can change saved appearance'; END IF;
  BEGIN
    PERFORM * FROM public.feedback_submissions;
    RAISE EXCEPTION 'Feedback is visible to an ordinary account';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN
    PERFORM public.pace_submit_feedback('00000000-0000-4000-8000-000000000500','bug','Calendar issue','The date jumps twice.');
    RAISE EXCEPTION 'Another account confirmed a private feedback submission';
  EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
END $$;
RESET ROLE;
SET ROLE anon;
DO $$ BEGIN
  BEGIN
    PERFORM public.pace_import_canvas_course('school.instructure.com','{}','[]');
    RAISE EXCEPTION 'Anonymous user can import';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
RESET ROLE;
SET ROLE service_role;
DO $$ BEGIN
  IF (SELECT count(*) FROM public.feedback_submissions) <> 1
    OR NOT EXISTS (
      SELECT 1 FROM public.feedback_submissions
      WHERE user_id = '00000000-0000-0000-0000-000000000101'
        AND category = 'bug' AND title = 'Calendar issue'
        AND description = 'The date jumps twice.' AND created_at IS NOT NULL
    ) THEN RAISE EXCEPTION 'Feedback was missing, duplicated, or stored without attribution'; END IF;
END $$;
INSERT INTO public.canvas_connections (user_id,origin,encrypted_token,snapshot,fetched_at,next_refresh_at)
 VALUES
 ('00000000-0000-0000-0000-000000000101','https://school.instructure.com','sealed-1','{}',now()-interval '7 hours',now()-interval '1 hour'),
 ('00000000-0000-0000-0000-000000000102','https://school.instructure.com','sealed-2','{}',now(),now()+interval '6 hours'),
 ('00000000-0000-0000-0000-000000000103','https://other.instructure.com','sealed-3','{}',now()-interval '8 hours',now()-interval '2 hours');
DO $$ DECLARE target uuid; lease uuid; BEGIN
  SELECT user_id,lease_id INTO STRICT target,lease FROM public.pace_claim_canvas_refresh('https://school.instructure.com');
  IF target <> '00000000-0000-0000-0000-000000000101' OR lease IS NULL THEN
    RAISE EXCEPTION 'Wrong Canvas connection claimed';
  END IF;
  IF EXISTS (SELECT 1 FROM public.pace_claim_canvas_refresh('https://school.instructure.com')) THEN
    RAISE EXCEPTION 'Canvas connection claimed twice';
  END IF;
  IF EXISTS (SELECT 1 FROM public.pace_claim_canvas_refresh('https://school.instructure.com','00000000-0000-0000-0000-000000000102')) THEN
    RAISE EXCEPTION 'Canvas manual refresh ignored its cooldown';
  END IF;
  DELETE FROM public.canvas_connections WHERE user_id = target;
  UPDATE public.canvas_connections SET snapshot = '{"stale":true}' WHERE user_id = target AND lease_id = lease;
  IF FOUND THEN RAISE EXCEPTION 'A detached Canvas lease wrote after disconnect'; END IF;
END $$;
DO $$ DECLARE n integer; user_num integer; BEGIN
  FOR n IN 1..10 LOOP
    IF NOT public.pace_consume_cloud_quick_add_quota('00000000-0000-0000-0000-000000000101') THEN
      RAISE EXCEPTION 'Cloud AI quota rejected an in-limit request';
    END IF;
  END LOOP;
  IF public.pace_consume_cloud_quick_add_quota('00000000-0000-0000-0000-000000000101') THEN
    RAISE EXCEPTION 'Cloud AI quota failed to enforce the user cap';
  END IF;
  IF NOT public.pace_consume_cloud_quick_add_quota('00000000-0000-0000-0000-000000000102') THEN
    RAISE EXCEPTION 'Cloud AI quota locked out a second user';
  END IF;
  FOR n IN 1..9 LOOP
    IF NOT public.pace_consume_cloud_quick_add_quota('00000000-0000-0000-0000-000000000102') THEN
      RAISE EXCEPTION 'Cloud AI quota blocked an in-limit request';
    END IF;
  END LOOP;
  FOR user_num IN 103..106 LOOP
    FOR n IN 1..10 LOOP
      IF NOT public.pace_consume_cloud_quick_add_quota(('00000000-0000-0000-0000-000000000' || user_num)::uuid) THEN
        RAISE EXCEPTION 'Cloud AI workspace allowance was exhausted too early';
      END IF;
    END LOOP;
  END LOOP;
  IF public.pace_consume_cloud_quick_add_quota('00000000-0000-0000-0000-000000000107') THEN
    RAISE EXCEPTION 'Cloud AI workspace cap accepted the sixty-first request';
  END IF;
END $$;
DO $$ DECLARE n integer; BEGIN
  FOR n IN 1..12 LOOP
    IF NOT public.pace_consume_canvas_quota('00000000-0000-0000-0000-000000000101') THEN
      RAISE EXCEPTION 'Canvas quota rejected an in-limit request';
    END IF;
  END LOOP;
  IF public.pace_consume_canvas_quota('00000000-0000-0000-0000-000000000101') THEN
    RAISE EXCEPTION 'Canvas quota did not stop the thirteenth request';
  END IF;
  -- Background reminders: one claim per reminder slot and channel.
  IF NOT public.pace_claim_reminder('00000000-0000-0000-0000-000000000101', 'due:task:2026-12-08', 'push', 'due') THEN
    RAISE EXCEPTION 'Background reminder was not claimed';
  END IF;
  IF public.pace_claim_reminder('00000000-0000-0000-0000-000000000101', 'due:task:2026-12-08', 'push', 'due') THEN
    RAISE EXCEPTION 'Background reminder was claimed twice';
  END IF;
  IF NOT public.pace_claim_reminder('00000000-0000-0000-0000-000000000101', 'due:task:2026-12-08', 'email', 'due') THEN
    RAISE EXCEPTION 'Email fallback slot was blocked by the push claim';
  END IF;
  IF NOT public.pace_claim_reminder('00000000-0000-0000-0000-000000000101', 'due:task:2026-12-09', 'push', 'due') THEN
    RAISE EXCEPTION 'The next local day was not a fresh reminder slot';
  END IF;
  IF (SELECT count(*) FROM pg_proc WHERE proname = 'pace_claim_deadline_push') <> 0 THEN
    RAISE EXCEPTION 'The retired deadline claim function is still installed';
  END IF;
  INSERT INTO public.reminder_runs (pushed, mailed, skipped, expired) VALUES (1, 0, 0, 0);
END $$;
RESET ROLE;
SET ROLE authenticated;
SET request.jwt.claim.sub = '00000000-0000-0000-0000-000000000101';
DO $$ DECLARE saved public.notification_settings; seen integer; touched integer; BEGIN
  IF has_table_privilege('authenticated', 'public.notification_log', 'SELECT')
     OR has_table_privilege('authenticated', 'public.reminder_runs', 'SELECT')
     OR has_function_privilege('authenticated', 'public.pace_claim_reminder(uuid,text,text,text)', 'EXECUTE') THEN
    RAISE EXCEPTION 'The reminder ledger or claim function is reachable from the app';
  END IF;
  IF NOT has_table_privilege('authenticated', 'public.notification_settings', 'UPDATE') THEN
    RAISE EXCEPTION 'Accounts cannot save their reminder settings';
  END IF;
  INSERT INTO public.notification_settings DEFAULT VALUES RETURNING * INTO saved;
  IF saved.user_id <> auth.uid() OR saved.digest_hour <> 7 OR saved.planned_hour <> 17
     OR saved.digest_enabled IS NOT TRUE OR saved.due_enabled IS NOT TRUE
     OR saved.email_fallback IS NOT FALSE THEN
    RAISE EXCEPTION 'Reminder settings defaults are wrong: %', saved;
  END IF;
  BEGIN
    UPDATE public.notification_settings SET digest_hour = 24 WHERE user_id = auth.uid();
    RAISE EXCEPTION 'An out-of-range digest hour was accepted';
  EXCEPTION WHEN check_violation THEN NULL;
  END;
  SELECT count(*) INTO seen FROM public.notification_settings;
  IF seen <> 1 THEN RAISE EXCEPTION 'Account sees % reminder settings rows', seen; END IF;
  PERFORM set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000102', true);
  SELECT count(*) INTO seen FROM public.notification_settings;
  IF seen <> 0 THEN RAISE EXCEPTION 'Another account can read reminder settings';
  END IF;
  UPDATE public.notification_settings SET digest_hour = 9;
  GET DIAGNOSTICS touched = ROW_COUNT;
  IF touched <> 0 THEN RAISE EXCEPTION 'Another account can change reminder settings'; END IF;
END $$;
SQL
echo 'RLS, single-use invites, recurrence, background reminder claims, Canvas refresh, Cloud Quick Add quotas, feedback, and appearance checks passed.'
