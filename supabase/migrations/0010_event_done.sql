-- =====================================================================
-- App familiar · Marcar un evento (de una fecha) como pagado o hecho
-- Ejecuta en Supabase > SQL Editor.
-- =====================================================================
create table if not exists public.event_done (
  event_id        uuid not null references public.events(id) on delete cascade,
  occ_date        date not null,                                    -- la fecha de esa repetición
  family_id       uuid not null references public.families(id) on delete cascade,
  debt_id         uuid references public.fin_debts(id) on delete set null,
  amount_applied  numeric(14,2),                                    -- lo que se restó del saldo (para deshacer)
  done_at         timestamptz not null default now(),
  done_by         text default (auth.jwt() ->> 'email'),
  primary key (event_id, occ_date)
);

alter table public.event_done enable row level security;
drop policy if exists event_done_select on public.event_done;
drop policy if exists event_done_write on public.event_done;
create policy event_done_select on public.event_done for select to authenticated using (public.is_family_member(family_id));
create policy event_done_write on public.event_done for all to authenticated
  using (public.is_family_manager(family_id)) with check (public.is_family_manager(family_id));
grant select, insert, update, delete on public.event_done to authenticated, service_role;
