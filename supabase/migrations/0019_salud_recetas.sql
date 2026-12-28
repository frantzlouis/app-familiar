-- =====================================================================
-- App familiar · Salud: recetas y horarios de medicamentos
--  - Una receta por medicamento y persona: cada cuántas horas, desde cuándo y por cuánto tiempo
--  - Aviso unos minutos antes de cada toma
--  - Registro de tomas ("Tomada")
-- También cambia el programador de avisos a cada minuto (para avisar 2 o 5 minutos antes).
-- Ejecuta en Supabase > SQL Editor.
-- =====================================================================
create table if not exists public.health_meds (
  id              uuid primary key default gen_random_uuid(),
  family_id       uuid not null references public.families(id) on delete cascade,
  person_id       uuid not null references public.people(id) on delete cascade,
  medication      text not null,
  dose            text,                                     -- 1 tableta de 500 mg, 5 ml…
  every_hours     int not null check (every_hours > 0),
  start_date      date not null,                            -- primera toma
  start_time      time not null,
  duration_value  int check (duration_value > 0),
  duration_unit   text not null default 'dias' check (duration_unit in ('dias','semanas','meses','continuo')),
  end_at          timestamp,                                -- se calcula solo (hora local); nulo = uso continuo
  notify_before   int not null default 5 check (notify_before in (0, 2, 5, 10, 15, 30)),
  prescribed_by   text,
  notes           text,
  active          boolean not null default true,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  updated_by      text
);

create table if not exists public.health_med_doses (
  med_id           uuid not null references public.health_meds(id) on delete cascade,
  dose_at          timestamp not null,                      -- hora programada de la toma (local)
  family_id        uuid not null references public.families(id) on delete cascade,
  taken_at         timestamptz not null default now(),
  taken_by_person  uuid references public.people(id) on delete set null,
  primary key (med_id, dose_at)
);

-- Fin del tratamiento a partir de la duración
create or replace function public.health_meds_end()
returns trigger language plpgsql as $$
declare first_dose timestamp := new.start_date + new.start_time;
begin
  if new.duration_unit = 'continuo' or new.duration_value is null then
    new.end_at := null;
  else
    new.end_at := first_dose + case new.duration_unit
      when 'dias' then make_interval(days => new.duration_value)
      when 'semanas' then make_interval(weeks => new.duration_value)
      else make_interval(months => new.duration_value) end;
  end if;
  return new;
end $$;

drop trigger if exists health_meds_end on public.health_meds;
create trigger health_meds_end before insert or update on public.health_meds
  for each row execute function public.health_meds_end();
drop trigger if exists health_meds_touch on public.health_meds;
create trigger health_meds_touch before insert or update on public.health_meds
  for each row execute function public.touch_row();

do $$
declare t text;
begin
  foreach t in array array['health_meds','health_med_doses'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists %I on public.%I', t || '_select', t);
    execute format('drop policy if exists %I on public.%I', t || '_write', t);
    execute format('create policy %I on public.%I for select to authenticated using (public.is_family_member(family_id))', t || '_select', t);
    execute format('create policy %I on public.%I for all to authenticated using (public.is_family_manager(family_id)) with check (public.is_family_manager(family_id))', t || '_write', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated, service_role', t);
  end loop;
end $$;

-- Programador de avisos: cada minuto (antes cada 5) para poder avisar 2 o 5 minutos antes de cada toma
select cron.schedule(
  'enviar-avisos',
  '* * * * *',
  $$
  select net.http_post(
    url := 'https://krhdarcwrppsfnukucyk.supabase.co/functions/v1/send-reminders',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-cron-secret', (select value from public.app_secrets where key = 'cron_secret')
    ),
    body := '{}'::jsonb
  );
  $$
);

-- Debe decir '* * * * *'
select jobname, schedule from cron.job where jobname = 'enviar-avisos';
