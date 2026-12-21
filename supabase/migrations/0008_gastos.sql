-- =====================================================================
-- App familiar · Economía · Registro de gastos, ahorros e ingresos del día a día
-- Ejecuta en Supabase > SQL Editor.
-- =====================================================================
create table if not exists public.fin_transactions (
  id          uuid primary key default gen_random_uuid(),
  family_id   uuid not null references public.families(id) on delete cascade,
  tx_date     date not null default current_date,
  kind        text not null default 'gasto' check (kind in ('gasto','ahorro','ingreso')),
  amount      numeric(14,2) not null check (amount > 0),
  category    text,
  place       text,                                         -- dónde: Walmart, OXXO, farmacia…
  account_id  uuid references public.fin_accounts(id) on delete set null,
  goal_id     uuid references public.fin_goals(id) on delete set null,   -- ahorro para una meta
  person_id   uuid references public.people(id) on delete set null,
  notes       text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  updated_by  text
);
create index if not exists fin_tx_family_date_idx on public.fin_transactions(family_id, tx_date);

alter table public.fin_transactions enable row level security;
drop policy if exists fin_transactions_select on public.fin_transactions;
drop policy if exists fin_transactions_insert on public.fin_transactions;
drop policy if exists fin_transactions_update on public.fin_transactions;
drop policy if exists fin_transactions_delete on public.fin_transactions;
create policy fin_transactions_select on public.fin_transactions for select to authenticated using (public.is_family_member(family_id));
create policy fin_transactions_insert on public.fin_transactions for insert to authenticated with check (public.is_family_manager(family_id));
create policy fin_transactions_update on public.fin_transactions for update to authenticated using (public.is_family_manager(family_id)) with check (public.is_family_manager(family_id));
create policy fin_transactions_delete on public.fin_transactions for delete to authenticated using (public.is_family_manager(family_id));

drop trigger if exists fin_transactions_touch on public.fin_transactions;
create trigger fin_transactions_touch before insert or update on public.fin_transactions
  for each row execute function public.touch_row();

grant select, insert, update, delete on public.fin_transactions to authenticated, service_role;

-- Un ahorro ligado a una meta suma (o resta, al borrarlo/cambiarlo) en "lo ahorrado" de la meta
create or replace function public.sync_goal_saved()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op in ('UPDATE','DELETE') and old.kind = 'ahorro' and old.goal_id is not null then
    update public.fin_goals set saved = greatest(0, saved - old.amount) where id = old.goal_id;
  end if;
  if tg_op in ('INSERT','UPDATE') and new.kind = 'ahorro' and new.goal_id is not null then
    update public.fin_goals set saved = saved + new.amount where id = new.goal_id;
  end if;
  return coalesce(new, old);
end $$;

drop trigger if exists fin_transactions_goal on public.fin_transactions;
create trigger fin_transactions_goal after insert or update or delete on public.fin_transactions
  for each row execute function public.sync_goal_saved();
