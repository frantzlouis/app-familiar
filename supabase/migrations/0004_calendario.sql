-- =====================================================================
-- App familiar · Fase 2 · Calendario y compromisos
-- Los cumpleaños NO se guardan aquí: salen de "Personas".
-- Ejecuta en Supabase > SQL Editor.
-- =====================================================================

create table if not exists public.events (
  id          uuid primary key default gen_random_uuid(),
  family_id   uuid not null references public.families(id) on delete cascade,
  title       text not null,
  kind        text not null default 'compromiso'
              check (kind in ('compromiso','cita','escuela','pago','viaje','otro')),
  start_date  date not null,
  all_day     boolean not null default true,
  start_time  time,
  end_time    time,
  leave_time  time,                                   -- hora de salir de casa
  location    text,
  notes       text,
  person_ids  uuid[] not null default '{}',           -- quiénes van (tabla people)
  repeat      text not null default 'none' check (repeat in ('none','weekly','monthly','yearly')),
  reminders   int[] not null default '{}',            -- minutos antes para avisar (Fase 2b)
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  updated_by  text
);
create index if not exists events_family_date_idx on public.events(family_id, start_date);

drop trigger if exists events_touch on public.events;
create trigger events_touch
  before insert or update on public.events
  for each row execute function public.touch_row();

alter table public.events enable row level security;

drop policy if exists events_select on public.events;
drop policy if exists events_insert on public.events;
drop policy if exists events_update on public.events;
drop policy if exists events_delete on public.events;

create policy events_select on public.events for select to authenticated
  using (public.is_family_member(family_id));
create policy events_insert on public.events for insert to authenticated
  with check (public.is_family_manager(family_id));
create policy events_update on public.events for update to authenticated
  using (public.is_family_manager(family_id)) with check (public.is_family_manager(family_id));
create policy events_delete on public.events for delete to authenticated
  using (public.is_family_manager(family_id));

grant select, insert, update, delete on public.events to authenticated;
