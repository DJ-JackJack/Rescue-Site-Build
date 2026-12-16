-- Videos sent in for reaction episodes, 2026-12-17.
-- Taea asked for somewhere to point people who want to send a video for her reaction episodes, without anyone's
-- personal email or phone going public. The Send a Video page's form sends a link to the video (not the file), who
-- made it, how they'd like to be credited, a note and their email, and two yeses: they made it or have the creator's
-- OK, and it's OK to react to it and show parts of it. Only editors can see them, on the edit page's Reaction videos
-- screen. Ones marked done are deleted 90 days later.
create table if not exists public.video_submissions (
  id uuid primary key default gen_random_uuid(),
  video_url text not null check (video_url ~* '^https?://[^\s]+$' and length(video_url) <= 500),
  made_by text check (length(made_by) <= 200),    -- who made the video, as they told us
  credit text check (length(credit) <= 80),       -- the name or handle they'd like to be credited as
  note text check (length(note) <= 2000),
  email text not null check (length(email) <= 200),
  own_or_ok boolean not null check (own_or_ok),   -- they made it, or the creator said it's OK to send
  react_ok boolean not null check (react_ok),     -- it's OK to react to it and show parts of it
  handled boolean not null default false,
  handled_at timestamptz,
  created_at timestamptz not null default now(),
  notified_at timestamptz                         -- when the editors' phones were told
);
alter table public.video_submissions enable row level security;
drop policy if exists video_submissions_admin on public.video_submissions;
create policy video_submissions_admin on public.video_submissions for all to authenticated using (public.is_admin()) with check (public.is_admin());
revoke all on public.video_submissions from anon, authenticated;
grant select, delete on public.video_submissions to authenticated;
grant update (handled, handled_at) on public.video_submissions to authenticated;

-- The form's only way in. Same kind of checks and limits as submit_message.
create or replace function public.submit_video(p_url text, p_email text, p_made_by text default null, p_credit text default null,
                                               p_note text default null, p_own_or_ok boolean default false, p_react_ok boolean default false)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if p_url is null or trim(p_url) !~* '^https?://[^\s]+$' or length(trim(p_url)) > 500 then raise exception 'bad link'; end if;
  if p_email is null or p_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' or length(p_email) > 200 then raise exception 'bad email'; end if;
  if not coalesce(p_own_or_ok, false) or not coalesce(p_react_ok, false) then raise exception 'needs ok'; end if;
  if length(coalesce(p_made_by,'')) > 200 or length(coalesce(p_credit,'')) > 80 or length(coalesce(p_note,'')) > 2000 then raise exception 'too long'; end if;
  if (select count(*) from public.video_submissions where lower(email) = lower(trim(p_email)) and created_at > now() - interval '1 hour') >= 5
     or (select count(*) from public.video_submissions where created_at > now() - interval '1 hour') >= 40 then
    raise exception 'slow down';
  end if;
  insert into public.video_submissions (video_url, email, made_by, credit, note, own_or_ok, react_ok)
  values (trim(p_url), trim(p_email), nullif(trim(p_made_by),''), nullif(trim(p_credit),''), nullif(trim(p_note),''), true, true);
end $$;
revoke all on function public.submit_video(text,text,text,text,text,boolean,boolean) from public, authenticated;
grant execute on function public.submit_video(text,text,text,text,text,boolean,boolean) to anon;

-- For the notify-message Edge Function: marks the videos not yet announced as announced, and returns only the credit
-- each asked for, so a notification never says more than that.
create or replace function public.video_claim() returns jsonb
language sql security definer set search_path = '' as $$
  with claimed as (
    update public.video_submissions set notified_at = now()
    where notified_at is null and created_at > now() - interval '1 day'
    returning credit, made_by, created_at)
  select jsonb_build_object('items', coalesce((select jsonb_agg(jsonb_build_object('credit', left(coalesce(credit, made_by), 80)) order by created_at) from claimed), '[]'::jsonb));
$$;
revoke execute on function public.video_claim() from public, anon, authenticated;
grant execute on function public.video_claim() to service_role;

-- A new video: ask notify-message to tell the editors' phones (it checks video_claim itself).
create or replace function public.video_notify() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  begin
    perform net.http_post(
      url := 'https://yysfgsdwlddeilktumza.supabase.co/functions/v1/notify-message',
      body := '{"action":"video"}'::jsonb,
      headers := '{"Content-Type": "application/json"}'::jsonb,
      timeout_milliseconds := 10000);
  exception when others then
    raise warning 'video_notify: %', sqlerrm; -- an alert problem must never stop a video from saving
  end;
  return null;
end $$;
revoke execute on function public.video_notify() from public, anon, authenticated;
drop trigger if exists video_notify on public.video_submissions;
create trigger video_notify after insert on public.video_submissions for each statement execute function public.video_notify();

-- Done ones go 90 days after they were marked done (with the other nightly clean-up).
do $$
begin
  perform cron.unschedule(jobid) from cron.job where jobname = 'clear-old-video-links';
  perform cron.schedule('clear-old-video-links', '29 7 * * *', $q$delete from public.video_submissions where handled and handled_at < now() - interval '90 days'$q$);
end $$;
