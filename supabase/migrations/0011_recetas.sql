-- =====================================================================
-- App familiar · Fase 5 · Recetas, plan semanal y lista del súper
-- Ejecuta en Supabase > SQL Editor.
-- =====================================================================
create table if not exists public.recipes (
  id          uuid primary key default gen_random_uuid(),
  family_id   uuid not null references public.families(id) on delete cascade,
  name        text not null,
  description text,
  servings    int not null default 4 check (servings between 1 and 50),
  minutes     int,
  tags        text[] not null default '{}',
  ingredients text[] not null default '{}',      -- una línea por ingrediente: "2 tazas arroz"
  steps       text,
  notes       text,
  source      text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  updated_by  text
);

create table if not exists public.food_avoid (
  id          uuid primary key default gen_random_uuid(),
  family_id   uuid not null references public.families(id) on delete cascade,
  person_id   uuid not null references public.people(id) on delete cascade,
  ingredient  text not null,
  reason      text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  updated_by  text
);

create table if not exists public.meal_plan (
  id          uuid primary key default gen_random_uuid(),
  family_id   uuid not null references public.families(id) on delete cascade,
  plan_date   date not null,
  meal        text not null check (meal in ('desayuno','comida','cena','colacion')),
  recipe_id   uuid references public.recipes(id) on delete cascade,
  free_text   text,                                -- algo sin receta: "Tacos de la esquina"
  servings    int,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  updated_by  text
);
create index if not exists meal_plan_family_date_idx on public.meal_plan(family_id, plan_date);

create table if not exists public.shopping_items (
  id          uuid primary key default gen_random_uuid(),
  family_id   uuid not null references public.families(id) on delete cascade,
  name        text not null,
  qty         text,
  section     text not null default 'Otros',
  checked     boolean not null default false,
  from_plan   boolean not null default false,     -- generado desde el plan semanal
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  updated_by  text
);

do $$
declare t text;
begin
  foreach t in array array['recipes','food_avoid','meal_plan','shopping_items'] loop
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
    execute format('grant select, insert, update, delete on public.%I to authenticated, service_role', t);
  end loop;
end $$;
