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
SET ROLE authenticated;
SET request.jwt.claim.sub = '00000000-0000-0000-0000-000000000101';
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
END $$;
SET request.jwt.claim.sub = '00000000-0000-0000-0000-000000000101';
SELECT public.pace_remove_space_member(:'space', '00000000-0000-0000-0000-000000000102');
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
DO $$ DECLARE n integer; BEGIN
  FOR n IN 1..12 LOOP
    IF NOT public.pace_consume_canvas_quota('00000000-0000-0000-0000-000000000101') THEN
      RAISE EXCEPTION 'Canvas quota rejected an in-limit request';
    END IF;
  END LOOP;
  IF public.pace_consume_canvas_quota('00000000-0000-0000-0000-000000000101') THEN
    RAISE EXCEPTION 'Canvas quota did not stop the thirteenth request';
  END IF;
  IF (SELECT count(*) FROM public.pace_claim_deadline_push('2026-12-08T09:00Z')) <> 1 THEN RAISE EXCEPTION 'Due reminder was not claimed'; END IF;
  IF (SELECT count(*) FROM public.pace_claim_deadline_push('2026-12-08T09:00Z')) <> 0 THEN RAISE EXCEPTION 'Reminder was claimed twice'; END IF;
END $$;
SQL
echo 'RLS, single-use invites, recurrence, push claims, and Canvas import checks passed.'
