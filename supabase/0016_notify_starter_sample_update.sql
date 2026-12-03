-- One-time setup: Stage E part 2b (MASTER_BRIEFING.md §4) -- the supervisor-facing half of the
-- starred-Library-update notification feature. Part 2a (supabase/0015, already run) let a
-- subscriber PULL in an update to a starter sample they hold a copy of, via "Check for New
-- Samples"; this is the PUSH half -- an email telling them that update is waiting, so they know
-- to go look, rather than finding out only if they happen to check.
--
-- Reuses 0008/0013's exact pattern: pg_net for a non-blocking async HTTP call to Resend's API,
-- and the same 'resend_api_key' secret already stored in Supabase Vault -- no new provider, no
-- new API key, no Edge Function needed.
--
-- Restricted to the supervisor account (same auth.email() gating used throughout -- see
-- 0005/0009) since this emails real subscribers; called from the app via
-- supabase.rpc('notify_starter_sample_update', { p_sample_id }).
--
-- Run this once, in Supabase's SQL Editor. Safe to re-run (every statement is idempotent).

create or replace function public.notify_starter_sample_update(p_sample_id uuid)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  api_key text;
  sample_title text;
  rec record;
  notified_count integer := 0;
begin
  if auth.email() <> 'jamesar@jar-and-a.com' then
    raise exception 'Only the supervisor account can send this notification.';
  end if;

  select project ->> 'title' into sample_title
  from public.library_entries
  where id = p_sample_id and is_starter_sample = true;

  if sample_title is null then
    raise exception 'That Library entry is not a starter sample (or no longer exists).';
  end if;

  select decrypted_secret into api_key from vault.decrypted_secrets where name = 'resend_api_key' limit 1;
  -- Same safety rule as 0008/0013: skip silently rather than ever erroring this over a missing
  -- secret -- the app still reports 0 notified either way, which is the honest outcome.
  if api_key is null then
    return 0;
  end if;

  for rec in
    select distinct u.email
    from public.library_entries copy
    join auth.users u on u.id = copy.user_id
    where copy.source_sample_id = p_sample_id
  loop
    perform net.http_post(
      url := 'https://api.resend.com/emails',
      headers := jsonb_build_object(
        'Authorization', 'Bearer ' || api_key,
        'Content-Type', 'application/json'
      ),
      body := jsonb_build_object(
        'from', 'noreply@the-erp-doctor.com',
        'to', rec.email,
        'subject', 'A Taxonomy Builder sample you use has been updated',
        'text',
          'The starter sample "' || sample_title || '", which you have a copy of in your ' ||
          'Taxonomy Builder Library, has been updated.' || chr(10) || chr(10) ||
          'Sign in and use "Check for New Samples" in your Library sidebar to review the ' ||
          'update and, if you''d like it, replace your copy with the new version -- your own ' ||
          'copy is never changed automatically.'
      )
    );
    notified_count := notified_count + 1;
  end loop;

  return notified_count;
end;
$$;

grant execute on function public.notify_starter_sample_update(uuid) to authenticated;
