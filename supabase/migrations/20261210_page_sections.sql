-- Sections added to the pages from the edit page, 2026-12-10.
-- Taea asked to add whole new sections herself, like one on Behind the Scenes about getting the yard ready for at-home
-- Sniffaris. Each row is one section: a small label, a heading, its words, a photo beside them and buttons that link
-- somewhere, all optional but the heading.
-- The build marks the places on each page a section can go (see site/sectionspots.mjs): just below the top of the
-- page, and just below each of its sections. "s.behind-the-scenes.1a2b3c4d" is the place below one section, keyed by
-- that section's heading (or its id), so it stays with it when the page around it changes. Sections in the same place
-- show in "Order", then oldest first.
create table if not exists public.page_sections (
  id uuid primary key default gen_random_uuid(),
  page text not null check (page ~ '^[a-z0-9-]{1,60}$'),        -- the page, like "behind-the-scenes" or "home"
  spot text not null check (spot ~ '^s\.[a-z0-9-]{1,60}\.[0-9a-f]{8}(-[0-9]+)?$'),
  eyebrow text check (length(eyebrow) <= 60),                    -- the small label above the heading, like "In the works"
  heading text not null check (length(heading) between 1 and 200),
  body text check (length(body) <= 10000),                       -- paragraphs, "## " for a smaller heading
  photo_url text check (length(photo_url) <= 500),
  photo_frame jsonb check (photo_frame is null or jsonb_typeof(photo_frame) = 'object'),
  photo_alt text check (length(photo_alt) <= 300),
  photo_side text not null default 'right' check (photo_side in ('right', 'left')),
  links jsonb not null default '[]'::jsonb check (jsonb_typeof(links) = 'array' and jsonb_array_length(links) <= 6), -- [{"url": "https://…", "label": "…"}]
  published boolean not null default true,
  publish_at timestamptz,
  sort int not null default 100,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

do $$
declare t text := 'page_sections';
begin
  execute format('alter table public.%I enable row level security', t);
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = t and policyname = t || '_public') then
    execute format('create policy %I on public.%I for select to anon, authenticated using (published)', t || '_public', t);
    execute format('create policy %I on public.%I for all to authenticated using (public.is_admin()) with check (public.is_admin())', t || '_admin', t);
    -- like everything else with "Show on the site": nothing shows before its go-live time, except to editors
    execute format('create policy %I on public.%I as restrictive for select to anon using (publish_at is null or publish_at <= now())', t || '_on_time', t);
    execute format('create policy %I on public.%I as restrictive for select to authenticated using (publish_at is null or publish_at <= now() or public.is_admin())', t || '_on_time_signed_in', t);
  end if;
  execute format('revoke all on public.%I from anon, authenticated', t);
  execute format('grant select on public.%I to anon', t);
  execute format('grant select, insert, update, delete on public.%I to authenticated', t);
  if not exists (select 1 from pg_trigger where tgname = t || '_touch') then
    execute format('create trigger %I before update on public.%I for each row execute function public.touch_updated_at()', t || '_touch', t);
    execute format('create trigger %I after update or delete on public.%I for each row execute function public.keep_history()', t || '_history', t);
  end if;
end $$;

-- A section set to go live at a time gets a phone alert when it does, like everything else.
create or replace function public.live_due() returns table (tbl text, row_id uuid, publish_at timestamptz, title text, what text)
language plpgsql stable security definer set search_path = '' as $$
declare k record;
begin
  for k in select * from (values
      ('articles', 'title', 'Twin Squawk', 'true'),
      ('animals', 'name', 'Animal', 'people_ok'),
      ('goals', 'title', 'Shelter goal', 'true'),
      ('partners', 'name', 'Rescue or shelter', 'feature_ok'),
      ('events', 'title', 'Event', 'true'),
      ('collabs', 'title', 'Collaboration', 'true'),
      ('sniffari_programs', 'coalesce(program_name, shelter_name)', 'Day-out program', 'true'),
      ('foster_programs', 'coalesce(program_name, shelter_name)', 'Foster program', 'true'),
      ('adventures', 'title', 'Day out', 'true'),
      ('videos', 'title', 'Day-out video', 'true'),
      ('places', 'name', 'Dog-friendly place', 'true'),
      ('help_resources', 'name', 'Help listing', 'true'),
      ('page_photos', '''A photo on the '' || page || '' page''', 'Photo', 'true'),
      ('page_sections', 'heading', 'Section', 'true')
    ) v(t, label_sql, kind, extra) loop
    return query execute format(
      'select %L::text, x.id, x.publish_at, left((%s)::text, 120), %L::text from public.%I x
       where x.published and %s and x.publish_at <= now() and x.publish_at > now() - interval ''2 days''
         and not exists (select 1 from public.went_live w where w.tbl = %L and w.row_id = x.id and w.publish_at = x.publish_at)',
      k.t, k.label_sql, k.kind, k.t, k.extra, k.t);
  end loop;
end $$;
revoke execute on function public.live_due() from public, anon, authenticated;

-- Recently deleted can bring a section back. The tables added since October (fan art, supporters, the games and their
-- credits) were listed on Recently deleted but Restore skipped them; they can be brought back now too.
create or replace function public.restore_deleted(p_id bigint) returns int
language plpgsql security definer set search_path = '' as $$
declare
  v_tx bigint;
  e record;
  n int := 0;
  tables text[] := array['partners','goals','goal_bars','animals','events','collabs','sniffari_programs','foster_programs','adventures','help_resources','videos','places','page_photos','page_sections','articles','fanart','supporters','game_situations','match_pairs','game_questions','game_scenarios','game_art','checked_by','messages','site_text'];
begin
  if not public.is_admin() then raise exception 'not allowed' using errcode = '42501'; end if;
  select h.tx into v_tx from public.content_history h where h.id = p_id and h.op = 'delete' and h.restored_at is null;
  if v_tx is null then raise exception 'That one was already restored or is too old.'; end if;
  for e in
    select h.id, h.tbl, h.data from public.content_history h
    where h.tx = v_tx and h.op = 'delete' and h.restored_at is null
    order by array_position(tables, h.tbl), h.id
  loop
    if not (e.tbl = any(tables)) then continue; end if;
    execute format('insert into public.%I select * from jsonb_populate_record(null::public.%I, $1) on conflict do nothing', e.tbl, e.tbl) using e.data;
    update public.content_history set restored_at = now() where id = e.id;
    n := n + 1;
  end loop;
  return n;
end $$;
revoke execute on function public.restore_deleted(bigint) from public, anon;
grant execute on function public.restore_deleted(bigint) to authenticated;
