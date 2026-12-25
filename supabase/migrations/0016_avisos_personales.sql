-- =====================================================================
-- App familiar · Avisos personales
--  - Tarea asignada a alguien (por otra persona) → aviso a esa persona
--  - Evento en el que agregan a alguien → aviso a esa persona
--  - Registro nuevo o cambio en Creighton → aviso a los demás usuarios
-- Los avisos se encolan y se envían al momento (la cola se revisa también cada 5 min).
-- Requiere 0005 (avisos) y 0015 (Creighton aviso). Ejecuta en Supabase > SQL Editor.
-- =====================================================================

-- 1) Cola de avisos (solo la usa el servidor)
create table if not exists public.notify_queue (
  id            bigserial primary key,
  family_id     uuid not null references public.families(id) on delete cascade,
  user_ids      uuid[] not null default '{}',   -- a quién (vacío = toda la familia)
  exclude_user  uuid,                           -- a quién no (quien hizo el cambio)
  title         text not null,
  body          text,
  url           text,
  tag           text,
  created_at    timestamptz not null default now(),
  sent_at       timestamptz
);
create index if not exists notify_queue_pending on public.notify_queue (id) where sent_at is null;
alter table public.notify_queue enable row level security;
revoke all on public.notify_queue from anon, authenticated;
grant all on public.notify_queue to service_role;
grant usage, select on sequence public.notify_queue_id_seq to service_role;

-- 2) Opción en Creighton para avisar de cambios
alter table public.creighton_settings add column if not exists notify_changes boolean not null default true;

-- 3) Ayudantes
create or replace function public.fam_user_name(fid uuid, uid uuid)
returns text language sql stable security definer set search_path = public as $$
  select coalesce(nullif(display_name, ''), split_part(email, '@', 1))
  from public.family_users where family_id = fid and user_id = uid;
$$;

create or replace function public.notify_enqueue(fid uuid, targets uuid[], excl uuid, p_title text, p_body text, p_url text, p_tag text)
returns void language plpgsql security definer set search_path = public, extensions as $$
begin
  insert into public.notify_queue (family_id, user_ids, exclude_user, title, body, url, tag)
  values (fid, coalesce(targets, '{}'), excl, p_title, p_body, p_url, p_tag);
  -- Despertar la función para enviarlo ya (si falla, la corrida de cada 5 min lo envía)
  begin
    perform net.http_post(
      url := 'https://krhdarcwrppsfnukucyk.supabase.co/functions/v1/send-reminders',
      headers := jsonb_build_object('Content-Type', 'application/json',
                 'x-cron-secret', (select value from public.app_secrets where key = 'cron_secret')),
      body := '{"queue":true}'::jsonb);
  exception when others then null;
  end;
end $$;

-- 4) Creighton: registro nuevo o modificado → aviso a los demás
create or replace function public.trg_creighton_notify()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  who text := coalesce(public.fam_user_name(new.family_id, auth.uid()), 'Alguien');
  others uuid[];
begin
  if not coalesce((select notify_changes from public.creighton_settings where family_id = new.family_id), true) then
    return new;
  end if;
  select coalesce(array_agg(user_id), '{}') into others
  from public.family_users where family_id = new.family_id and user_id is distinct from auth.uid();
  if array_length(others, 1) is null then return new; end if;
  perform public.notify_enqueue(new.family_id, others, auth.uid(),
    case when tg_op = 'INSERT' then 'Creighton: nueva observación' else 'Creighton: registro modificado' end,
    who || case when tg_op = 'INSERT' then ' registró el ' else ' modificó el ' end || to_char(new.entry_date, 'DD/MM/YYYY'),
    'https://frantzlouis.github.io/app-familiar/#/creighton', 'creighton-cambios');
  return new;
end $$;

drop trigger if exists creighton_notify on public.creighton_entries;
create trigger creighton_notify after insert or update on public.creighton_entries
  for each row execute function public.trg_creighton_notify();

-- 5) Tareas: asignada a una persona por alguien más → aviso a esa persona
create or replace function public.trg_chore_notify()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  target uuid;
  who text := coalesce(public.fam_user_name(new.family_id, auth.uid()), 'Alguien');
begin
  if new.person_id is null or not new.active then return new; end if;
  if tg_op = 'UPDATE' and new.person_id is not distinct from old.person_id then return new; end if;
  select user_id into target from public.people where id = new.person_id;
  if target is null or target = auth.uid() then return new; end if;  -- sin usuario o se la asignó solo
  perform public.notify_enqueue(new.family_id, array[target], null,
    'Se te asignó una tarea', new.title || ' · asignada por ' || who,
    'https://frantzlouis.github.io/app-familiar/#/tareas', 'tarea-' || new.id);
  return new;
end $$;

drop trigger if exists chore_notify on public.chores;
create trigger chore_notify after insert or update on public.chores
  for each row execute function public.trg_chore_notify();

-- 6) Eventos: agregan a una persona → aviso a esa persona
create or replace function public.trg_event_notify()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  added uuid[];
  targets uuid[];
  who text := coalesce(public.fam_user_name(new.family_id, auth.uid()), 'Alguien');
begin
  added := array(select unnest(new.person_ids)
                 except select unnest(case when tg_op = 'UPDATE' then old.person_ids else '{}'::uuid[] end));
  if array_length(added, 1) is null then return new; end if;
  select coalesce(array_agg(distinct user_id), '{}') into targets
  from public.people where id = any(added) and user_id is not null and user_id is distinct from auth.uid();
  if array_length(targets, 1) is null then return new; end if;
  perform public.notify_enqueue(new.family_id, targets, null,
    'Te agregaron a un evento: ' || new.title,
    to_char(new.start_date, 'DD/MM/YYYY')
      || case when not new.all_day and new.start_time is not null then ' · ' || to_char(new.start_time, 'HH24:MI') else '' end
      || ' · por ' || who,
    'https://frantzlouis.github.io/app-familiar/#/calendario', 'evento-' || new.id);
  return new;
end $$;

drop trigger if exists event_notify on public.events;
create trigger event_notify after insert or update of person_ids on public.events
  for each row execute function public.trg_event_notify();

-- 7) Ligar cada persona con su usuario de la app (por el primer nombre, si coincide uno solo)
update public.people p set user_id = fu.user_id
from public.family_users fu
where p.user_id is null and p.family_id = fu.family_id
  and coalesce(fu.display_name, '') <> ''
  and (p.full_name ilike split_part(fu.display_name, ' ', 1) || '%' or p.nickname ilike split_part(fu.display_name, ' ', 1) || '%')
  and (select count(*) from public.people p2 where p2.family_id = p.family_id
       and (p2.full_name ilike split_part(fu.display_name, ' ', 1) || '%' or p2.nickname ilike split_part(fu.display_name, ' ', 1) || '%')) = 1;

-- Revisa el resultado: cada usuario debe aparecer junto a su persona.
-- Si alguno sale vacío, lígalo en la app: Familia → tocar a la persona → "Usa la app como".
select coalesce(fu.display_name, fu.email) as usuario, p.full_name as persona
from public.family_users fu left join public.people p on p.user_id = fu.user_id and p.family_id = fu.family_id;
