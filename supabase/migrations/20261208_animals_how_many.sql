-- How many animals one listing is, 2026-12-08. A bonded pair like "Babe & Buster" shares one card on Happy Tales,
-- but they're two dogs: the counts on Happy Tales and the home page, and the "home within 3 months" numbers, add this
-- up instead of counting cards. 1 for almost everyone.

alter table public.animals
  add column if not exists how_many int not null default 1 check (how_many between 1 and 20);

update public.animals set how_many = 2 where name = 'Babe & Buster' and how_many = 1;
