-- =====================================================================
-- App familiar · Creighton: aviso nocturno para registrar la observación del día
-- A partir de la hora indicada, avisa cada N minutos a las personas elegidas
-- hasta que exista el registro de hoy (o hasta la hora límite).
-- Ejecuta en Supabase > SQL Editor.
-- =====================================================================
create table if not exists public.creighton_settings (
  family_id    uuid primary key references public.families(id) on delete cascade,
  remind       boolean not null default true,
  remind_time  time not null default '21:00',
  until_time   time not null default '23:55',
  every_min    int  not null default 5 check (every_min in (5, 10, 15, 30)),
  user_ids     uuid[] not null default '{}',     -- a quién avisar (vacío = a toda la familia)
  updated_at   timestamptz not null default now(),
  updated_by   text
);

drop trigger if exists creighton_settings_touch on public.creighton_settings;
create trigger creighton_settings_touch
  before insert or update on public.creighton_settings
  for each row execute function public.touch_row();

alter table public.creighton_settings enable row level security;
drop policy if exists cs_select on public.creighton_settings;
drop policy if exists cs_write  on public.creighton_settings;
create policy cs_select on public.creighton_settings for select to authenticated
  using (public.is_family_member(family_id));
create policy cs_write on public.creighton_settings for all to authenticated
  using (public.is_family_manager(family_id)) with check (public.is_family_manager(family_id));
grant select, insert, update, delete on public.creighton_settings to authenticated;
grant all on public.creighton_settings to service_role;

-- Configuración inicial: 9:00 pm, cada 5 minutos, para Abigail (si su usuario se llama así)
insert into public.creighton_settings (family_id, user_ids)
select f.id,
       coalesce((select array_agg(fu.user_id) from public.family_users fu
                 where fu.family_id = f.id
                   and (fu.display_name ilike '%abigail%' or fu.email ilike '%abigail%')), '{}')
from public.families f
on conflict (family_id) do nothing;

-- Revisa a quién quedó asignado (si sale vacío, elígela en la app: Creighton > Aviso nocturno)
select s.remind_time, s.every_min, s.until_time,
       (select string_agg(coalesce(fu.display_name, fu.email), ', ') from public.family_users fu
        where fu.user_id = any(s.user_ids) and fu.family_id = s.family_id) as avisar_a
from public.creighton_settings s;
