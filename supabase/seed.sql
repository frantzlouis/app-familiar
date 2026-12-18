-- =====================================================================
-- Ejecuta UNA SOLA VEZ, después de 0001_base.sql.
-- Crea la familia e invita a los dos usuarios con sus roles.
-- >>> Cambia el nombre de la familia y los dos correos <<<
-- =====================================================================
with f as (
  insert into public.families (name) values ('Mi familia') returning id
)
insert into public.family_invites (family_id, email, display_name, is_admin, is_manager)
select f.id, lower(x.email), x.name, x.is_admin, x.is_manager
from f, (values
  ('tu_correo@ejemplo.com',      'Papá', true,  true),   -- Administrador y Gerente
  ('correo_esposa@ejemplo.com',  'Mamá', false, true)    -- Gerente
) as x(email, name, is_admin, is_manager);
