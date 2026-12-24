-- A Place for the Lost, 2026-12-24: a memorial wall page Taea asked for.
-- * memorials: the animals on the wall. Taea's own (ours) sit at the top, beside her words; the ones visitors sent
--   follow, once she has approved them. Each has a photo, a name and their story.
-- * memorial_submissions: a memorial sent through the page's form (a photo, the pet's name, their story, and an email
--   only if they chose to give one), waiting for Taea. Only editors can read it, and the photo sits in the private
--   memorial-inbox bucket. Approving copies the photo to the public photos and adds it to memorials; approving or
--   rejecting then deletes the submission, its photo and any email. Rejecting is silent: nothing is ever sent.
--   "Hold" keeps it waiting, out of the start screen's list, until she decides. The submit-memorial function is the
--   only way in: it checks everything and saves the photo and the row with the server's key.
-- * memorial_comments: a few words a visitor leaves for an animal on the wall. Nothing shows until Taea approves it;
--   until then only editors can see it. Rejecting deletes it, silently. submit_memorial_comment is the only way in.
-- * memorial_links: the page's grief support links and its children's books, each shown only when Taea says so.
-- Nothing on this page goes public by itself, and nothing on it counts or ranks anything.

create table if not exists public.memorials (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(name) between 1 and 80),
  story text check (length(story) <= 3000),
  photo_url text not null check (length(photo_url) <= 500),
  photo_alt text check (length(photo_alt) <= 300),            -- what's in the photo, for people who can't see it
  w int check (w > 0), h int check (h > 0),                   -- its size, when it's known
  ours boolean not null default false,                        -- one of the channel's own, shown at the top
  published boolean not null default true,
  publish_at timestamptz,
  sort int not null default 100,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.memorial_submissions (
  id uuid primary key default gen_random_uuid(),
  image_path text not null unique check (image_path ~ '^[0-9a-f-]{36}\.jpg$'), -- in the private memorial-inbox bucket
  w int not null check (w between 1 and 4000),
  h int not null check (h between 1 and 4000),
  name text not null check (length(name) between 1 and 80),   -- the pet's name
  story text not null check (length(story) between 1 and 3000),
  email text check (length(email) <= 200),                    -- optional: anonymous is welcome; never shown
  held boolean not null default false,                        -- Taea tapped Hold: waiting until she decides
  created_at timestamptz not null default now(),
  notified_at timestamptz                                     -- when the editors' phones were told
);

create table if not exists public.memorial_comments (
  id uuid primary key default gen_random_uuid(),
  memorial_id uuid not null references public.memorials (id) on delete cascade,
  name text check (length(name) <= 60),                       -- optional, shown with the words
  body text not null check (length(body) between 1 and 1000),
  approved boolean not null default false,                    -- only approved words are ever shown
  approved_at timestamptz,
  held boolean not null default false,
  created_at timestamptz not null default now(),
  notified_at timestamptz
);
create index if not exists memorial_comments_memorial on public.memorial_comments (memorial_id);

create table if not exists public.memorial_links (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('grief', 'book')),       -- a grief support link, or a children's book
  title text not null check (length(title) between 1 and 200),
  by text check (length(by) <= 200),                          -- who runs it, or who wrote the book
  url text check (length(url) <= 500 and url ~ '^https://'),
  phone text check (length(phone) <= 80),                     -- a support line, with its hours if they're short
  note text check (length(note) <= 400),
  photo_url text check (length(photo_url) <= 500),            -- a book's cover, only where it's OK to show it
  photo_alt text check (length(photo_alt) <= 300),
  published boolean not null default true,
  publish_at timestamptz,
  sort int not null default 100,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.memorials enable row level security;
alter table public.memorial_submissions enable row level security;
alter table public.memorial_comments enable row level security;
alter table public.memorial_links enable row level security;
do $$ begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'memorials' and policyname = 'memorials_public') then
    create policy memorials_public on public.memorials for select to anon, authenticated using (published);
    create policy memorials_admin on public.memorials for all to authenticated using (public.is_admin()) with check (public.is_admin());
    create policy memorials_on_time on public.memorials as restrictive for select to anon using (publish_at is null or publish_at <= now());
    create policy memorials_on_time_signed_in on public.memorials as restrictive for select to authenticated using (publish_at is null or publish_at <= now() or public.is_admin());
    create policy memorial_links_public on public.memorial_links for select to anon, authenticated using (published);
    create policy memorial_links_admin on public.memorial_links for all to authenticated using (public.is_admin()) with check (public.is_admin());
    create policy memorial_links_on_time on public.memorial_links as restrictive for select to anon using (publish_at is null or publish_at <= now());
    create policy memorial_links_on_time_signed_in on public.memorial_links as restrictive for select to authenticated using (publish_at is null or publish_at <= now() or public.is_admin());
    create policy memorial_submissions_admin on public.memorial_submissions for all to authenticated using (public.is_admin()) with check (public.is_admin());
    -- approved words, for an animal visitors can see (the memorials policies above decide that)
    create policy memorial_comments_public on public.memorial_comments for select to anon, authenticated
      using (approved and exists (select 1 from public.memorials m where m.id = memorial_id));
    create policy memorial_comments_admin on public.memorial_comments for all to authenticated using (public.is_admin()) with check (public.is_admin());
  end if;
end $$;
revoke all on public.memorials, public.memorial_submissions, public.memorial_comments, public.memorial_links from anon, authenticated;
grant select on public.memorials, public.memorial_links, public.memorial_comments to anon;
grant select, insert, update, delete on public.memorials, public.memorial_links to authenticated;
grant select, delete on public.memorial_submissions, public.memorial_comments to authenticated;
grant update (held) on public.memorial_submissions to authenticated;
grant update (approved, approved_at, held, name, body) on public.memorial_comments to authenticated;

do $$ begin
  if not exists (select 1 from pg_trigger where tgname = 'memorials_touch') then
    create trigger memorials_touch before update on public.memorials for each row execute function public.touch_updated_at();
    create trigger memorials_history after update or delete on public.memorials for each row execute function public.keep_history();
    create trigger memorial_links_touch before update on public.memorial_links for each row execute function public.touch_updated_at();
    create trigger memorial_links_history after update or delete on public.memorial_links for each row execute function public.keep_history();
  end if;
end $$;
-- (submissions and comments keep no history: rejected ones and senders' emails are gone for good, as the Privacy
-- page says.)

-- The photos people send. Private: only editors can look at them (to approve or reject) or delete them, and only the
-- submit-memorial function, with the server's key, can add one. Each is a JPEG the sender's browser has redrawn.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('memorial-inbox', 'memorial-inbox', false, 4194304, array['image/jpeg'])
on conflict (id) do nothing;
do $$ begin
  if not exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'memorial_inbox_admin_select') then
    create policy memorial_inbox_admin_select on storage.objects for select to authenticated using (bucket_id = 'memorial-inbox' and public.is_admin());
    create policy memorial_inbox_admin_delete on storage.objects for delete to authenticated using (bucket_id = 'memorial-inbox' and public.is_admin());
  end if;
end $$;

-- Whether there's room for another memorial: 5 a day from one email (when one is given), and 20 an hour from
-- everyone together, so the queue can't be flooded.
create or replace function public.memorial_room(p_email text default null) returns boolean
language sql stable security definer set search_path = '' as $$
  select (nullif(trim(coalesce(p_email, '')), '') is null
          or (select count(*) from public.memorial_submissions where lower(email) = lower(trim(p_email)) and created_at > now() - interval '1 day') < 5)
     and (select count(*) from public.memorial_submissions where created_at > now() - interval '1 hour') < 20;
$$;

-- Saves a memorial (submit-memorial calls this after storing the photo). Checks everything again, and the room.
create or replace function public.memorial_add(p_image_path text, p_w int, p_h int, p_name text, p_story text, p_email text default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid; v_email text := nullif(trim(coalesce(p_email, '')), '');
begin
  if v_email is not null and (v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' or length(v_email) > 200) then raise exception 'bad email'; end if;
  if length(trim(coalesce(p_name, ''))) not between 1 and 80 or length(trim(coalesce(p_story, ''))) not between 1 and 3000 then raise exception 'bad fields'; end if;
  if not public.memorial_room(v_email) then raise exception 'slow down'; end if;
  insert into public.memorial_submissions (image_path, w, h, name, story, email)
  values (p_image_path, p_w, p_h, trim(p_name), trim(p_story), v_email)
  returning id into v_id;
  return v_id;
end $$;

-- Leaves a few words for an animal on the wall. They wait, unseen, until Taea approves them. 30 an hour from
-- everyone together, and 10 an hour for any one animal.
create or replace function public.submit_memorial_comment(p_memorial uuid, p_body text, p_name text default null)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.memorials m where m.id = p_memorial and m.published and (m.publish_at is null or m.publish_at <= now())) then
    raise exception 'not found';
  end if;
  if length(trim(coalesce(p_body, ''))) not between 1 and 1000 then raise exception 'bad words'; end if;
  if length(trim(coalesce(p_name, ''))) > 60 then raise exception 'too long'; end if;
  if (select count(*) from public.memorial_comments where created_at > now() - interval '1 hour') >= 30
     or (select count(*) from public.memorial_comments where memorial_id = p_memorial and created_at > now() - interval '1 hour') >= 10 then
    raise exception 'slow down';
  end if;
  insert into public.memorial_comments (memorial_id, body, name) values (p_memorial, trim(p_body), nullif(trim(p_name), ''));
end $$;
revoke all on function public.submit_memorial_comment(uuid, text, text) from public, authenticated;
grant execute on function public.submit_memorial_comment(uuid, text, text) to anon;

-- For notify-message: marks what hasn't been announced yet as announced, and returns only the pet's name for each,
-- so a notification never says more than that.
create or replace function public.memorial_claim() returns jsonb
language sql security definer set search_path = '' as $$
  with claimed as (
    update public.memorial_submissions set notified_at = now()
    where notified_at is null and created_at > now() - interval '1 day'
    returning name, created_at)
  select jsonb_build_object('items', coalesce((select jsonb_agg(jsonb_build_object('name', left(name, 80)) order by created_at) from claimed), '[]'::jsonb));
$$;
create or replace function public.memorial_comment_claim() returns jsonb
language sql security definer set search_path = '' as $$
  with claimed as (
    update public.memorial_comments c set notified_at = now()
    where c.notified_at is null and not c.approved and c.created_at > now() - interval '1 day'
    returning c.memorial_id, c.created_at)
  select jsonb_build_object('items', coalesce((select jsonb_agg(jsonb_build_object('name', left(m.name, 80)) order by claimed.created_at)
    from claimed join public.memorials m on m.id = claimed.memorial_id), '[]'::jsonb));
$$;

revoke execute on function public.memorial_room(text) from public, anon, authenticated;
revoke execute on function public.memorial_add(text, int, int, text, text, text) from public, anon, authenticated;
revoke execute on function public.memorial_claim() from public, anon, authenticated;
revoke execute on function public.memorial_comment_claim() from public, anon, authenticated;
grant execute on function public.memorial_room(text) to service_role;
grant execute on function public.memorial_add(text, int, int, text, text, text) to service_role;
grant execute on function public.memorial_claim() to service_role;
grant execute on function public.memorial_comment_claim() to service_role;

-- Something new: ask notify-message to tell the editors' phones (it checks the claim functions itself, so the call
-- carries nothing but which kind).
create or replace function public.memorial_notify() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  begin
    perform net.http_post(
      url := 'https://yysfgsdwlddeilktumza.supabase.co/functions/v1/notify-message',
      body := jsonb_build_object('action', case when tg_table_name = 'memorial_comments' then 'memorialcomment' else 'memorial' end),
      headers := '{"Content-Type": "application/json"}'::jsonb,
      timeout_milliseconds := 10000);
  exception when others then
    raise warning 'memorial_notify: %', sqlerrm; -- an alert problem must never stop anything from saving
  end;
  return null;
end $$;
revoke execute on function public.memorial_notify() from public, anon, authenticated;
drop trigger if exists memorial_notify on public.memorial_submissions;
create trigger memorial_notify after insert on public.memorial_submissions for each statement execute function public.memorial_notify();
drop trigger if exists memorial_comment_notify on public.memorial_comments;
create trigger memorial_comment_notify after insert on public.memorial_comments for each statement execute function public.memorial_notify();

-- The monthly link check also tries the page's grief links and book links.
create or replace function public.start_link_check() returns int
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  t text; r record; n int := 0;
  lists text[] := array['help_resources', 'partners', 'events', 'collabs', 'goals', 'sniffari_programs', 'foster_programs',
    'places', 'adventures', 'videos', 'animals', 'articles', 'page_sections', 'fanart', 'checked_by', 'memorial_links'];
begin
  create temp table found_links (tbl text, row_id text, url text, label text) on commit drop;
  foreach t in array lists loop
    if to_regclass('public.' || t) is null then continue; end if;
    execute format($q$
      insert into found_links
      select distinct %L, x.id::text, u #>> '{}',
        left(coalesce(j->>'name', j->>'title', j->>'program_name', j->>'shelter_name', j->>'heading', j->>'credit'), 200)
      from public.%I x, to_jsonb(x) j, jsonb_path_query(j, 'strict $.** ? (@.type() == "string" && @ like_regex "^https?://")') u
    $q$, t, t);
  end loop;
  delete from found_links where url ~ '\s' or length(url) > 2000 or url ~* '/storage/v1/object/' or url ~* '^https?://([a-z0-9-]+\.)*terrortwinsflock\.com(/|$)';
  -- links no longer on the site are forgotten; "It opens fine" answers for links still there are kept
  delete from link_checks lc where not exists (select 1 from found_links f where f.tbl = lc.tbl and f.row_id = lc.row_id and f.url = lc.url);
  insert into link_checks (tbl, row_id, url, label)
    select distinct on (tbl, row_id, url) tbl, row_id, url, label from found_links
    on conflict (tbl, row_id, url) do update set label = excluded.label, request_id = null, status = null, error = null, checked_at = null;
  -- one request for each address, however many items use it
  for r in select distinct url from link_checks loop
    update link_checks set request_id = net.http_get(url := r.url, timeout_milliseconds := 20000) where url = r.url;
    n := n + 1;
  end loop;
  return n;
end $$;
revoke all on function public.start_link_check() from public, anon, authenticated;
