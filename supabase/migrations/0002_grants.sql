-- =====================================================================
-- App familiar · Permisos de tabla para usuarios con sesión
-- Los proyectos nuevos de Supabase ya no dan estos permisos solos.
-- RLS sigue decidiendo QUÉ filas ve cada quien; esto solo abre la puerta.
-- =====================================================================
grant usage on schema public to authenticated;

grant select, update            on public.families       to authenticated;
grant select, update, delete    on public.family_users   to authenticated;
grant select, insert, update, delete on public.family_invites to authenticated;
grant select, insert, update, delete on public.people         to authenticated;

grant execute on function public.is_family_member(uuid)  to authenticated;
grant execute on function public.is_family_manager(uuid) to authenticated;
grant execute on function public.is_family_admin(uuid)   to authenticated;
grant execute on function public.accept_invite()         to authenticated;
