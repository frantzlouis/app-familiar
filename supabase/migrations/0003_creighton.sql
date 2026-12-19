-- =====================================================================
-- App familiar · Fase 1 · Fertilidad (Modelo Creighton)
-- Un registro por día y por familia. Ejecuta en Supabase > SQL Editor.
-- =====================================================================

create table if not exists public.creighton_entries (
  id           uuid primary key default gen_random_uuid(),
  family_id    uuid not null references public.families(id) on delete cascade,
  entry_date   date not null,
  new_cycle    boolean not null default false,               -- día 1 de un nuevo ciclo
  bleeding     text check (bleeding in ('H','M','L','VL','B')),
  mucus        text check (mucus in ('0','2','2W','4','6','8','10','10DL','10SL','10WL')),
  descriptors  text[] not null default '{}',                  -- C, K, C/K, G, L, P, Y, B, R
  frequency    text check (frequency in ('X1','X2','X3','AD')),
  sticker      text check (sticker in ('roja','verde','verde_bebe','blanca_bebe','amarilla','amarilla_bebe')),
  is_peak      boolean not null default false,                -- Día Pico (P)
  intercourse  boolean not null default false,                -- Relación (I)
  notes        text,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  updated_by   text,
  unique (family_id, entry_date)
);

-- Quién y cuándo editó (función creada en 0001_base.sql)
drop trigger if exists creighton_touch on public.creighton_entries;
create trigger creighton_touch
  before insert or update on public.creighton_entries
  for each row execute function public.touch_row();

-- Seguridad: los miembros de la familia leen; los gerentes escriben
alter table public.creighton_entries enable row level security;

drop policy if exists creighton_select on public.creighton_entries;
drop policy if exists creighton_insert on public.creighton_entries;
drop policy if exists creighton_update on public.creighton_entries;
drop policy if exists creighton_delete on public.creighton_entries;

create policy creighton_select on public.creighton_entries for select to authenticated
  using (public.is_family_member(family_id));
create policy creighton_insert on public.creighton_entries for insert to authenticated
  with check (public.is_family_manager(family_id));
create policy creighton_update on public.creighton_entries for update to authenticated
  using (public.is_family_manager(family_id)) with check (public.is_family_manager(family_id));
create policy creighton_delete on public.creighton_entries for delete to authenticated
  using (public.is_family_manager(family_id));

grant select, insert, update, delete on public.creighton_entries to authenticated;
