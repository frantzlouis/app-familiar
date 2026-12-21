-- =====================================================================
-- App familiar · Fase 4 · Salud
-- Fichas por persona, citas médicas y cartilla de vacunación.
-- Ejecuta en Supabase > SQL Editor.
-- =====================================================================
create table if not exists public.health_profiles (
  id            uuid primary key default gen_random_uuid(),
  family_id     uuid not null references public.families(id) on delete cascade,
  person_id     uuid not null references public.people(id) on delete cascade,
  blood_type    text,
  allergies     text,
  conditions    text,
  medications   text,
  doctor        text,
  doctor_phone  text,
  insurance     text,
  notes         text,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  updated_by    text,
  unique (family_id, person_id)
);

create table if not exists public.health_appointments (
  id          uuid primary key default gen_random_uuid(),
  family_id   uuid not null references public.families(id) on delete cascade,
  person_id   uuid not null references public.people(id) on delete cascade,
  appt_date   date not null,
  appt_time   time,
  specialty   text,
  doctor      text,
  place       text,
  reason      text,
  notes       text,                                   -- indicaciones o resultado
  event_id    uuid references public.events(id) on delete set null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  updated_by  text
);

create table if not exists public.health_vaccines (
  id            uuid primary key default gen_random_uuid(),
  family_id     uuid not null references public.families(id) on delete cascade,
  person_id     uuid not null references public.people(id) on delete cascade,
  vaccine       text not null,
  dose          text,
  applied_date  date,
  next_date     date,                                 -- próxima dosis
  lot           text,
  place         text,
  notes         text,
  event_id      uuid references public.events(id) on delete set null,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  updated_by    text
);

do $$
declare t text;
begin
  foreach t in array array['health_profiles','health_appointments','health_vaccines'] loop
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
