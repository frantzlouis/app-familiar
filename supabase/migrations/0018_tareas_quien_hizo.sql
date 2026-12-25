-- =====================================================================
-- App familiar · Tareas: registrar quién hizo realmente cada tarea
-- Ejecuta en Supabase > SQL Editor.
-- =====================================================================
alter table public.chore_done
  add column if not exists done_by_person uuid references public.people(id) on delete set null;

-- Las tareas ya marcadas: se atribuyen a la persona del usuario que las marcó
update public.chore_done cd set done_by_person = p.id
from public.family_users fu
join public.people p on p.user_id = fu.user_id and p.family_id = fu.family_id
where cd.done_by_person is null and fu.family_id = cd.family_id and lower(fu.email) = lower(cd.done_by);
