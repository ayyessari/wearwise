-- Defense in depth: signed-in users only need row-level CRUD.
-- TRUNCATE bypasses Row Level Security, so it must never be granted to app roles.
revoke truncate, references, trigger on public.items, public.history, public.plans, public.settings from authenticated;
revoke all on public.items, public.history, public.plans, public.settings from anon;
