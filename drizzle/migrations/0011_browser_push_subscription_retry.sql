-- PostgreSQL requires SELECT access to both ON CONFLICT target columns.
-- The existing SELECT policy still restricts the identifiers to their owner.
grant select(user_id) on public.browser_push_subscriptions to authenticated;
