-- Work dates and deadlines are computed by the existing timezone-aware client.
-- Serialize changes to each series and commit completion/next occurrence together.
create function public.pace_set_task_completion(
  p_task uuid, p_done boolean, p_has_next boolean, p_next_due timestamptz, p_next_planned date
) returns void language plpgsql security invoker set search_path = '' as $$
declare current_task public.tasks%rowtype; series_id uuid;
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  select * into current_task from public.tasks where id = p_task and user_id = auth.uid();
  if not found then raise exception 'Task is unavailable'; end if;
  series_id := coalesce(current_task.recurrence_parent_id, current_task.id);
  perform pg_advisory_xact_lock(hashtextextended(auth.uid()::text || ':' || series_id::text, 0));
  select * into current_task from public.tasks where id = p_task and user_id = auth.uid() for update;
  if not found then raise exception 'Task is unavailable'; end if;
  if (current_task.status = 'done') = p_done then return; end if;

  update public.tasks set status = case when p_done then 'done' else 'todo' end,
    completed_at = case when p_done then now() else null end where id = p_task and user_id = auth.uid();

  if p_done and p_has_next and current_task.recurrence <> 'none' and not exists (
    select 1 from public.tasks
    where user_id = auth.uid() and recurrence_parent_id = series_id and status <> 'done' and id <> p_task
  ) then
    insert into public.tasks (
      user_id, title, description, course_id, project_id, milestone_id, task_type,
      status, priority, estimated_minutes, tags, recurrence, recurrence_interval,
      recurrence_days, recurrence_end, recurrence_parent_id, due_at, planned_date
    ) values (
      auth.uid(), current_task.title, current_task.description, current_task.course_id, current_task.project_id,
      current_task.milestone_id, current_task.task_type, 'todo', current_task.priority, current_task.estimated_minutes,
      current_task.tags, current_task.recurrence, current_task.recurrence_interval, current_task.recurrence_days,
      current_task.recurrence_end, series_id, p_next_due, p_next_planned
    );
  end if;
end;
$$;

create function public.pace_skip_task_occurrence(p_task uuid, p_next_due timestamptz, p_next_planned date)
returns void language plpgsql security invoker set search_path = '' as $$
declare current_task public.tasks%rowtype; series_id uuid;
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  select * into current_task from public.tasks where id = p_task and user_id = auth.uid();
  if not found then raise exception 'Task is unavailable'; end if;
  series_id := coalesce(current_task.recurrence_parent_id, current_task.id);
  perform pg_advisory_xact_lock(hashtextextended(auth.uid()::text || ':' || series_id::text, 0));
  if exists (
    select 1 from public.tasks
    where user_id = auth.uid() and recurrence_parent_id = series_id and status <> 'done' and id <> p_task
      and planned_date is not distinct from p_next_planned and due_at is not distinct from p_next_due
  ) then
    raise exception 'That next occurrence already exists. Refresh the task list before skipping.';
  end if;
  update public.tasks set planned_date = p_next_planned, due_at = p_next_due
    where id = p_task and user_id = auth.uid() and status <> 'done' and recurrence <> 'none';
  if not found then raise exception 'This occurrence can no longer be skipped'; end if;
end;
$$;
revoke all on function public.pace_set_task_completion(uuid, boolean, boolean, timestamptz, date),
  public.pace_skip_task_occurrence(uuid, timestamptz, date) from public, anon;
grant execute on function public.pace_set_task_completion(uuid, boolean, boolean, timestamptz, date),
  public.pace_skip_task_occurrence(uuid, timestamptz, date) to authenticated;
