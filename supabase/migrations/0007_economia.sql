-- =====================================================================
-- App familiar · Fase 3 · Economía
-- Cuentas, ingresos, deudas, metas de ahorro y presupuesto mensual.
-- Montos en pesos mexicanos. Ejecuta en Supabase > SQL Editor.
-- =====================================================================

-- Cuentas familiares: SOLO banco, alias y últimos 4 dígitos (nunca el número completo)
create table if not exists public.fin_accounts (
  id          uuid primary key default gen_random_uuid(),
  family_id   uuid not null references public.families(id) on delete cascade,
  name        text not null,                              -- alias: "Ahorro casa", "Gasto diario"
  bank        text,
  kind        text not null default 'debito'
              check (kind in ('debito','ahorro','inversion','credito','efectivo','otro')),
  last4       text check (last4 ~ '^[0-9]{4}$'),
  purpose     text,                                       -- para qué se usa
  balance     numeric(14,2),                              -- saldo aproximado (opcional)
  person_id   uuid references public.people(id) on delete set null,
  notes       text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  updated_by  text
);

create table if not exists public.fin_incomes (
  id          uuid primary key default gen_random_uuid(),
  family_id   uuid not null references public.families(id) on delete cascade,
  name        text not null,
  kind        text not null default 'nomina' check (kind in ('nomina','extra','otro')),
  amount      numeric(14,2) not null,
  frequency   text not null default 'quincenal'
              check (frequency in ('mensual','quincenal','catorcenal','semanal','unico')),
  income_date date,                                       -- para ingresos únicos
  person_id   uuid references public.people(id) on delete set null,
  account_id  uuid references public.fin_accounts(id) on delete set null,
  notes       text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  updated_by  text
);

create table if not exists public.fin_debts (
  id          uuid primary key default gen_random_uuid(),
  family_id   uuid not null references public.families(id) on delete cascade,
  name        text not null,
  kind        text not null default 'tarjeta'
              check (kind in ('tarjeta','nomina','personal','auto','hipoteca','otro')),
  lender      text,
  balance     numeric(14,2) not null default 0,
  annual_rate numeric(6,2),                               -- tasa anual en %
  payment     numeric(14,2),                              -- mensualidad o pago mínimo
  cut_day     int check (cut_day between 1 and 31),
  pay_day     int check (pay_day between 1 and 31),
  account_id  uuid references public.fin_accounts(id) on delete set null,
  person_id   uuid references public.people(id) on delete set null,
  event_id    uuid references public.events(id) on delete set null,   -- recordatorio en el Calendario
  notes       text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  updated_by  text
);

create table if not exists public.fin_goals (
  id          uuid primary key default gen_random_uuid(),
  family_id   uuid not null references public.families(id) on delete cascade,
  name        text not null,
  category    text not null default 'otro'
              check (category in ('auto','casa','ropa','hogar','oficina','vacaciones','otro')),
  target      numeric(14,2) not null,
  saved       numeric(14,2) not null default 0,
  target_date date,
  priority    int not null default 2 check (priority between 1 and 3),
  account_id  uuid references public.fin_accounts(id) on delete set null,
  notes       text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  updated_by  text
);

create table if not exists public.fin_budget (
  id          uuid primary key default gen_random_uuid(),
  family_id   uuid not null references public.families(id) on delete cascade,
  category    text not null,
  amount      numeric(14,2) not null,
  notes       text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  updated_by  text
);

-- Seguridad, auditoría y permisos para las cinco tablas
do $$
declare t text;
begin
  foreach t in array array['fin_accounts','fin_incomes','fin_debts','fin_goals','fin_budget'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists %I on public.%I', t || '_select', t);
    execute format('drop policy if exists %I on public.%I', t || '_insert', t);
    execute format('drop policy if exists %I on public.%I', t || '_update', t);
    execute format('drop policy if exists %I on public.%I', t || '_delete', t);
    execute format('create policy %I on public.%I for select to authenticated using (public.is_family_member(family_id))', t || '_select', t);
    execute format('create policy %I on public.%I for insert to authenticated with check (public.is_family_manager(family_id))', t || '_insert', t);
    execute format('create policy %I on public.%I for update to authenticated using (public.is_family_manager(family_id)) with check (public.is_family_manager(family_id))', t || '_update', t);
    execute format('create policy %I on public.%I for delete to authenticated using (public.is_family_manager(family_id))', t || '_delete', t);
    execute format('drop trigger if exists %I on public.%I', t || '_touch', t);
    execute format('create trigger %I before insert or update on public.%I for each row execute function public.touch_row()', t || '_touch', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    execute format('grant select, insert, update, delete on public.%I to service_role', t);
  end loop;
end $$;
