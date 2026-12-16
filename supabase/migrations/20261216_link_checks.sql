-- The monthly link check, 2026-12-16.
-- The site links to about 150 other websites, and websites change. Once a month the database tries every web link in
-- the edit page's lists (help listings, rescues, events, posts, places...) and notes the ones that are gone: "page not
-- found" (404 or 410), or a website whose name no longer exists. The edit page's start screen lists those under Needs
-- attention, each with a button to the item to fix it, and "It opens fine" for one that works for people (that answer
-- is kept, so it isn't flagged again). Links that turn the check away for other reasons (sites that block automated
-- visits, slow or busy sites) aren't flagged: they usually work for people.
-- It runs entirely in the database with pg_cron and pg_net: start_link_check() sends the requests, and
-- finish_link_check() reads the answers half an hour later.
create table if not exists public.link_checks (
  tbl text not null,                -- the table the link is in, like "help_resources"
  row_id text not null,             -- that item's id
  url text not null,
  label text,                       -- the item's name or title, as it was at the check
  request_id bigint,                -- pg_net's request, until its answer is read
  status int,                       -- the website's answer (200, 404...), or null for no answer
  error text,                       -- why there was no answer, like "Couldn't resolve host name"
  checked_at timestamptz,
  opens_fine boolean not null default false, -- an editor tapped "It opens fine"
  primary key (tbl, row_id, url)
);
alter table public.link_checks enable row level security;
drop policy if exists link_checks_read on public.link_checks;
create policy link_checks_read on public.link_checks for select to authenticated using (public.is_admin());
drop policy if exists link_checks_answer on public.link_checks;
create policy link_checks_answer on public.link_checks for update to authenticated using (public.is_admin()) with check (public.is_admin());
revoke all on public.link_checks from anon, authenticated;
grant select on public.link_checks to authenticated;
grant update (opens_fine) on public.link_checks to authenticated;

-- the lists whose links are checked: every web address anywhere in an item (its link, its extra links, a day out's
-- businesses...), except photos and this site's own pages
create or replace function public.start_link_check() returns int
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  t text; r record; n int := 0;
  lists text[] := array['help_resources', 'partners', 'events', 'collabs', 'goals', 'sniffari_programs', 'foster_programs',
    'places', 'adventures', 'videos', 'animals', 'articles', 'page_sections', 'fanart', 'checked_by'];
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

create or replace function public.finish_link_check() returns int
language plpgsql security definer set search_path = public, pg_temp as $$
declare n int;
begin
  update link_checks lc set status = h.status_code, error = case when h.timed_out then 'timed out' else left(h.error_msg, 300) end,
    checked_at = now(), request_id = null
  from net._http_response h where h.id = lc.request_id;
  get diagnostics n = row_count;
  return n;
end $$;

-- What the edit page shows: links that are gone, on items that still have that link (one fixed since isn't shown).
create or replace function public.broken_links() returns table (tbl text, row_id text, url text, label text, status int, error text, checked_at timestamptz)
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare r record; still boolean;
begin
  if not public.is_admin() then raise exception 'not allowed' using errcode = '42501'; end if;
  for r in select * from link_checks lc
    where not lc.opens_fine and (lc.status in (404, 410) or lc.error ~* 'resolve host|could not resolve|name or service not known')
    order by lc.label, lc.url
  loop
    execute format('select exists (select 1 from public.%I x where x.id::text = $1 and position($2 in to_jsonb(x)::text) > 0)', r.tbl)
      into still using r.row_id, r.url;
    if still then
      tbl := r.tbl; row_id := r.row_id; url := r.url; label := r.label; status := r.status; error := r.error; checked_at := r.checked_at;
      return next;
    end if;
  end loop;
end $$;

revoke all on function public.start_link_check() from public, anon, authenticated;
revoke all on function public.finish_link_check() from public, anon, authenticated;
revoke all on function public.broken_links() from public, anon;
grant execute on function public.broken_links() to authenticated;

-- on the 3rd of each month: the requests at 9:17 UTC, the answers read at 9:52
do $$
begin
  perform cron.unschedule(jobid) from cron.job where jobname in ('link-check-start', 'link-check-finish');
  perform cron.schedule('link-check-start', '17 9 3 * *', 'select public.start_link_check()');
  perform cron.schedule('link-check-finish', '52 9 3 * *', 'select public.finish_link_check()');
end $$;
