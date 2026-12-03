-- Phase 1: products (spec section 4, 7). Exactly 7 fixed rows, pack_kg =
-- 50, never inserted, updated or deleted by anyone after this migration
-- seeds them -- not even Main Management or a service-role connection.

create table public.products (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  description_key text not null unique,
  pack_kg smallint not null check (pack_kg = 50),
  display_order smallint not null unique,
  created_at timestamptz not null default now(),
  created_by uuid references public.profiles (id)
);

comment on table public.products is
  'C2, D1, D2: exactly 7 seeded rows, 50 kg bags, read-only for every '
  'role. Native names are never translated (spec section 9); '
  'description_key points at the translated products.* caption.';

insert into public.products (name, description_key, pack_kg, display_order) values
  ('Horii Aannii', 'dairyCattleFeed', 50, 1),
  ('Horii Foonii', 'beefCattleFeed', 50, 2),
  ('Hoolaa fi Re''ee', 'sheepAndGoatFeed', 50, 3),
  ('Lukkuu Jalqabdootaa', 'poultryStarterFeed', 50, 4),
  ('Lukkuu Guddattootaa', 'poultryGrowerFeed', 50, 5),
  ('Lukkuu Killee (Hanqaaquu)', 'layerFeed', 50, 6),
  ('Lukkuu Foonii', 'broilerFeed', 50, 7);

alter table public.products enable row level security;

create policy products_select_anyone
  on public.products for select
  to authenticated
  using (true);

-- No insert/update/delete policy for any role. RLS alone would still let
-- a service-role/superuser connection bypass it entirely, so this
-- trigger closes that gap too -- it is created only after the seed
-- insert above, and fires for every role without exception.
create function public.block_products_write()
returns trigger
language plpgsql
as $$
begin
  raise exception 'products is read-only: exactly 7 fixed rows (C2, D1, D2)';
end;
$$;

create trigger products_block_write
  before insert or update or delete on public.products
  for each row
  execute function public.block_products_write();
