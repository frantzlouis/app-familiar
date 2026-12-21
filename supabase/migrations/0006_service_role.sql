-- =====================================================================
-- App familiar · Permisos para la función de avisos (service_role)
-- Los proyectos nuevos de Supabase tampoco le dan permisos de tabla
-- al rol de servidor; sin esto la función no puede leer sus llaves.
-- =====================================================================
grant usage on schema public to service_role;
grant select, insert, update, delete on all tables in schema public to service_role;
alter default privileges in schema public grant select, insert, update, delete on tables to service_role;
