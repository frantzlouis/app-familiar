-- =====================================================================
-- App familiar · Fase 8 · Profesional: retos, plan de estudio, preguntas y simulacros
-- Ejecuta en Supabase > SQL Editor.
-- =====================================================================
create table if not exists public.pro_goals (
  id           uuid primary key default gen_random_uuid(),
  family_id    uuid not null references public.families(id) on delete cascade,
  person_id    uuid references public.people(id) on delete set null,
  title        text not null,
  kind         text not null default 'certificacion'
               check (kind in ('certificacion','idioma','programacion','curso','examen','otro')),
  provider     text,
  target_date  date,                                   -- fecha del examen o meta
  status       text not null default 'pendiente' check (status in ('pendiente','en_curso','logrado','pausado')),
  pass_score   int not null default 70 check (pass_score between 1 and 100),
  cost         numeric(14,2),
  link         text,
  notes        text,
  event_id     uuid references public.events(id) on delete set null,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  updated_by   text
);

create table if not exists public.pro_plan_items (
  id          uuid primary key default gen_random_uuid(),
  family_id   uuid not null references public.families(id) on delete cascade,
  goal_id     uuid not null references public.pro_goals(id) on delete cascade,
  title       text not null,
  due_date    date,
  hours       numeric(6,1),
  resource    text,
  done        boolean not null default false,
  sort        int not null default 0,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  updated_by  text
);

create table if not exists public.pro_questions (
  id           uuid primary key default gen_random_uuid(),
  family_id    uuid not null references public.families(id) on delete cascade,
  goal_id      uuid not null references public.pro_goals(id) on delete cascade,
  question     text not null,
  options      text[] not null,
  correct      int[] not null,                          -- índices de las respuestas correctas (desde 0)
  explanation  text,
  topic        text,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  updated_by   text
);

create table if not exists public.pro_attempts (
  id          uuid primary key default gen_random_uuid(),
  family_id   uuid not null references public.families(id) on delete cascade,
  goal_id     uuid not null references public.pro_goals(id) on delete cascade,
  total       int not null,
  correct     int not null,
  score       numeric(5,1) not null,
  minutes     numeric(6,1),
  details     jsonb,                                   -- por tema: aciertos y total
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  updated_by  text
);

do $$
declare t text;
begin
  foreach t in array array['pro_goals','pro_plan_items','pro_questions','pro_attempts'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists %I on public.%I', t || '_select', t);
    execute format('drop policy if exists %I on public.%I', t || '_write', t);
    execute format('create policy %I on public.%I for select to authenticated using (public.is_family_member(family_id))', t || '_select', t);
    execute format('create policy %I on public.%I for all to authenticated using (public.is_family_manager(family_id)) with check (public.is_family_manager(family_id))', t || '_write', t);
    execute format('drop trigger if exists %I on public.%I', t || '_touch', t);
    execute format('create trigger %I before insert or update on public.%I for each row execute function public.touch_row()', t || '_touch', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated, service_role', t);
  end loop;
end $$;
