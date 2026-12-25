-- =====================================================================
-- App familiar · Tareas: una tarea puede ser de varias personas
-- Ejecuta en Supabase > SQL Editor (después de 0016).
-- =====================================================================
alter table public.chores add column if not exists person_ids uuid[] not null default '{}';

-- Pasar el responsable que ya tenían las tareas a la nueva lista
update public.chores set person_ids = array[person_id]
where person_id is not null and person_ids = '{}';

-- Aviso a cada persona que agregan a una tarea (si no se agregó ella misma)
create or replace function public.trg_chore_notify()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  added uuid[];
  targets uuid[];
  who text := coalesce(public.fam_user_name(new.family_id, auth.uid()), 'Alguien');
begin
  if not new.active then return new; end if;
  added := array(select unnest(new.person_ids)
                 except select unnest(case when tg_op = 'UPDATE' then old.person_ids else '{}'::uuid[] end));
  if array_length(added, 1) is null then return new; end if;
  select coalesce(array_agg(distinct user_id), '{}') into targets
  from public.people where id = any(added) and user_id is not null and user_id is distinct from auth.uid();
  if array_length(targets, 1) is null then return new; end if;
  perform public.notify_enqueue(new.family_id, targets, null,
    'Se te asignó una tarea', new.title || ' · asignada por ' || who,
    'https://frantzlouis.github.io/app-familiar/#/tareas', 'tarea-' || new.id);
  return new;
end $$;

drop trigger if exists chore_notify on public.chores;
create trigger chore_notify after insert or update of person_ids, active on public.chores
  for each row execute function public.trg_chore_notify();
