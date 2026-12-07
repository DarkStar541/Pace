-- Run with psql -X -qAt -v ON_ERROR_STOP=1 against a private restored database.
-- This single statement reads a consistent snapshot and excludes auth credentials.
SELECT record
FROM (
  SELECT 1 AS stage, json_build_object('table', 'profiles', 'row', to_jsonb(r)) AS record FROM public.profiles r
  UNION ALL
  SELECT 2, json_build_object('table', 'courses', 'row', to_jsonb(r)) FROM public.courses r
  UNION ALL
  SELECT 3, json_build_object('table', 'projects', 'row', to_jsonb(r)) FROM public.projects r
  UNION ALL
  SELECT 4, json_build_object('table', 'milestones', 'row', to_jsonb(r)) FROM public.milestones r
  UNION ALL
  SELECT 5, json_build_object('table', 'tasks', 'row', to_jsonb(r)) FROM public.tasks r
  UNION ALL
  SELECT 6, json_build_object('table', 'subtasks', 'row', to_jsonb(r)) FROM public.subtasks r
  UNION ALL
  SELECT 7, json_build_object('table', 'focus_sessions', 'row', to_jsonb(r)) FROM public.focus_sessions r
) AS workspace
ORDER BY stage;
