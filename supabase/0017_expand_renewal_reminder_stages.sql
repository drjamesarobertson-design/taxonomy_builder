-- One-time setup: expands the staged renewal/trial-ending reminder emails (supabase/0013) from
-- five stages (30d/7d/1d/expired/one followup) to James's revised cadence (2026-12-07):
-- advance warnings at 30, 7, 3 and 1 days out, an expired notice, then four separate follow-up
-- nudges at 1, 2, 7 and 30 days after expiry (rather than a single combined one).
--
-- Replaces the same function from 0013 in place (same name, same table, same cron job) --
-- nothing else about the mechanism changes: still pg_net + the 'resend_api_key' Vault secret,
-- still gated by last_reminder_stage so a daily run never re-sends a stage already sent for the
-- current period, still reset to null by stripe-webhook whenever current_period_end moves
-- forward or a subscription is cancelled.
--
-- Run this once, in Supabase's SQL Editor. Safe to re-run.

create or replace function public.send_subscription_renewal_reminders()
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  api_key text;
  rec record;
  days_left integer;
  target_stage text;
  target_rank integer;
  last_rank integer;
  subject text;
  body_text text;
begin
  select decrypted_secret into api_key from vault.decrypted_secrets where name = 'resend_api_key' limit 1;
  if api_key is null then
    return;
  end if;

  for rec in
    select s.user_id, s.plan_key, s.current_period_end, s.last_reminder_stage, u.email
    from public.subscriptions s
    join auth.users u on u.id = s.user_id
    where s.plan_key <> 'free' and s.current_period_end is not null
  loop
    days_left := (rec.current_period_end::date - current_date);

    if days_left < -37 then
      continue; -- more than 30 days (plus a week's buffer) past expiry: the last follow-up already covered this
    elsif days_left <= -30 then
      target_stage := 'followup30';
    elsif days_left <= -7 then
      target_stage := 'followup7';
    elsif days_left <= -2 then
      target_stage := 'followup2';
    elsif days_left <= -1 then
      target_stage := 'followup1';
    elsif days_left = 0 then
      target_stage := 'expired';
    elsif days_left <= 1 then
      target_stage := '1d';
    elsif days_left <= 3 then
      target_stage := '3d';
    elsif days_left <= 7 then
      target_stage := '7d';
    elsif days_left <= 30 then
      target_stage := '30d';
    else
      continue; -- more than 30 days out: nothing due yet
    end if;

    target_rank := case target_stage
      when '30d' then 1 when '7d' then 2 when '3d' then 3 when '1d' then 4 when 'expired' then 5
      when 'followup1' then 6 when 'followup2' then 7 when 'followup7' then 8 when 'followup30' then 9
    end;
    last_rank := case rec.last_reminder_stage
      when '30d' then 1 when '7d' then 2 when '3d' then 3 when '1d' then 4 when 'expired' then 5
      when 'followup1' then 6 when 'followup2' then 7 when 'followup7' then 8 when 'followup30' then 9
      else 0
    end;
    if target_rank <= last_rank then
      continue; -- this stage (or a later one) was already sent for the current period
    end if;

    case target_stage
      when '30d' then
        subject := 'Your Taxonomy Builder subscription renews in 30 days';
        body_text := 'This is a reminder that your Taxonomy Builder subscription is due to renew in about 30 days, on ' || rec.current_period_end::date || '.' || chr(10) || chr(10) ||
          'No action is needed if you''d like it to continue -- it will renew automatically.';
      when '7d' then
        subject := 'Your Taxonomy Builder subscription renews in 7 days';
        body_text := 'This is a reminder that your Taxonomy Builder subscription is due to renew in about 7 days, on ' || rec.current_period_end::date || '.' || chr(10) || chr(10) ||
          'No action is needed if you''d like it to continue -- it will renew automatically.';
      when '3d' then
        subject := 'Your Taxonomy Builder subscription renews in 3 days';
        body_text := 'This is a reminder that your Taxonomy Builder subscription is due to renew in about 3 days, on ' || rec.current_period_end::date || '.' || chr(10) || chr(10) ||
          'No action is needed if you''d like it to continue -- it will renew automatically.';
      when '1d' then
        subject := 'Your Taxonomy Builder subscription renews tomorrow';
        body_text := 'This is a reminder that your Taxonomy Builder subscription renews tomorrow, ' || rec.current_period_end::date || '.' || chr(10) || chr(10) ||
          'No action is needed if you''d like it to continue -- it will renew automatically.';
      when 'expired' then
        subject := 'Your Taxonomy Builder subscription has expired';
        body_text := 'Your Taxonomy Builder subscription expired today, ' || rec.current_period_end::date || '.' || chr(10) || chr(10) ||
          'Sign in and visit the Pricing page to renew and keep access to your account.';
      when 'followup1' then
        subject := 'Your Taxonomy Builder subscription is still unrenewed';
        body_text := 'Your Taxonomy Builder subscription expired on ' || rec.current_period_end::date || ' and hasn''t been renewed yet.' || chr(10) || chr(10) ||
          'Sign in and visit the Pricing page whenever you''d like to pick it back up.';
      when 'followup2' then
        subject := 'Your Taxonomy Builder subscription is still unrenewed';
        body_text := 'Your Taxonomy Builder subscription expired on ' || rec.current_period_end::date || ' and still hasn''t been renewed.' || chr(10) || chr(10) ||
          'Sign in and visit the Pricing page whenever you''d like to pick it back up.';
      when 'followup7' then
        subject := 'Your Taxonomy Builder subscription is still unrenewed';
        body_text := 'It''s been a week since your Taxonomy Builder subscription expired on ' || rec.current_period_end::date || '.' || chr(10) || chr(10) ||
          'Sign in and visit the Pricing page whenever you''d like to pick it back up.';
      when 'followup30' then
        subject := 'Your Taxonomy Builder subscription is still unrenewed';
        body_text := 'It''s been a month since your Taxonomy Builder subscription expired on ' || rec.current_period_end::date || '.' || chr(10) || chr(10) ||
          'Sign in and visit the Pricing page whenever you''d like to pick it back up. This is the last reminder you''ll receive about it.';
    end case;

    perform net.http_post(
      url := 'https://api.resend.com/emails',
      headers := jsonb_build_object(
        'Authorization', 'Bearer ' || api_key,
        'Content-Type', 'application/json'
      ),
      body := jsonb_build_object(
        'from', 'noreply@the-erp-doctor.com',
        'to', rec.email,
        'subject', subject,
        'text', body_text
      )
    );

    update public.subscriptions set last_reminder_stage = target_stage where user_id = rec.user_id;
  end loop;
end;
$$;

-- The cron job itself (name, schedule, and the function it calls) is unchanged from 0013 --
-- nothing to re-schedule here.
