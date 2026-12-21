-- =====================================================================
-- App familiar · Fase 6 · Tareas de la casa
-- Ejecuta en Supabase > SQL Editor.
-- =====================================================================
create table if not exists public.chores (
  id          uuid primary key default gen_random_uuid(),
  family_id   uuid not null references public.families(id) on delete cascade,
  title       text not null,
  person_id   uuid references public.people(id) on delete set null,   -- responsable
  repeat      text not null default 'daily'
              check (repeat in ('none','daily','weekdays','weekly','monthly')),
  weekdays    int[] not null default '{}',          -- 0 = lunes … 6 = domingo (para 'weekly')
  start_date  date not null default current_date,
  due_time    time,
  notes       text,
  active      boolean not null default true,
  source      text,                                 -- 'escuela' para la tarea escolar (Fase 9)
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  updated_by  text
);

create table if not exists public.chore_done (
  chore_id    uuid not null references public.chores(id) on delete cascade,
  occ_date    date not null,
  family_id   uuid not null references public.families(id) on delete cascade,
  done_at     timestamptz not null default now(),
  done_by     text default (auth.jwt() ->> 'email'),
  primary key (chore_id, occ_date)
);

alter table public.chores enable row level security;
alter table public.chore_done enable row level security;

drop policy if exists chores_select on public.chores;
drop policy if exists chores_write on public.chores;
create policy chores_select on public.chores for select to authenticated using (public.is_family_member(family_id));
create policy chores_write on public.chores for all to authenticated
  using (public.is_family_manager(family_id)) with check (public.is_family_manager(family_id));

drop policy if exists chore_done_select on public.chore_done;
drop policy if exists chore_done_write on public.chore_done;
create policy chore_done_select on public.chore_done for select to authenticated using (public.is_family_member(family_id));
create policy chore_done_write on public.chore_done for all to authenticated
  using (public.is_family_manager(family_id)) with check (public.is_family_manager(family_id));

drop trigger if exists chores_touch on public.chores;
create trigger chores_touch before insert or update on public.chores for each row execute function public.touch_row();

grant select, insert, update, delete on public.chores, public.chore_done to authenticated, service_role;
