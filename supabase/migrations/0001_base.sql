-- =====================================================================
-- App familiar · Fase 0 · Base común
-- Familia, usuarios con roles, invitaciones y personas de la familia.
-- Ejecuta este archivo completo en Supabase > SQL Editor.
-- =====================================================================

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------
-- Tablas
-- ---------------------------------------------------------------------

-- Una familia (todo lo demás cuelga de aquí)
create table if not exists public.families (
  id         uuid primary key default gen_random_uuid(),
  name       text not null,
  created_at timestamptz not null default now()
);

-- Usuarios de la app (quienes inician sesión) y sus roles
--   is_admin   = Administrador: usuarios, roles y ajustes
--   is_manager = Gerente: agrega, modifica y elimina contenido en todos los módulos
create table if not exists public.family_users (
  family_id    uuid not null references public.families(id) on delete cascade,
  user_id      uuid not null references auth.users(id) on delete cascade,
  email        text not null,
  display_name text,
  is_admin     boolean not null default false,
  is_manager   boolean not null default false,
  created_at   timestamptz not null default now(),
  primary key (family_id, user_id)
);
create index if not exists family_users_user_idx on public.family_users(user_id);

-- Invitaciones: un correo invitado queda unido a la familia al entrar por primera vez
create table if not exists public.family_invites (
  family_id    uuid not null references public.families(id) on delete cascade,
  email        text not null check (email = lower(email)),
  display_name text,
  is_admin     boolean not null default false,
  is_manager   boolean not null default true,
  created_at   timestamptz not null default now(),
  primary key (family_id, email)
);

-- Personas de la familia (no necesitan usuario): familia nuclear y familia grande
create table if not exists public.people (
  id           uuid primary key default gen_random_uuid(),
  family_id    uuid not null references public.families(id) on delete cascade,
  full_name    text not null,
  nickname     text,
  relationship text,                                   -- Yo, Esposa, Hijo, Suegra, Cuñado…
  circle       text not null default 'nuclear' check (circle in ('nuclear','extendida')),
  birth_date   date,
  notes        text,
  user_id      uuid references auth.users(id) on delete set null,  -- si la persona usa la app
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  updated_by   text
);
create index if not exists people_family_idx on public.people(family_id);

-- ---------------------------------------------------------------------
-- Funciones de apoyo para la seguridad
-- ---------------------------------------------------------------------
create or replace function public.is_family_member(fid uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.family_users where family_id = fid and user_id = auth.uid());
$$;

create or replace function public.is_family_manager(fid uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.family_users where family_id = fid and user_id = auth.uid() and is_manager);
$$;

create or replace function public.is_family_admin(fid uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.family_users where family_id = fid and user_id = auth.uid() and is_admin);
$$;

-- Al entrar, la app llama a esta función: convierte las invitaciones del correo en membresía
create or replace function public.accept_invite()
returns void language plpgsql security definer set search_path = public as $$
declare
  v_email text := lower(auth.jwt() ->> 'email');
  r record;
begin
  if auth.uid() is null or v_email is null then return; end if;
  for r in select * from public.family_invites where email = v_email loop
    insert into public.family_users (family_id, user_id, email, display_name, is_admin, is_manager)
    values (r.family_id, auth.uid(), v_email, r.display_name, r.is_admin, r.is_manager)
    on conflict (family_id, user_id) do update
      set is_admin = excluded.is_admin,
          is_manager = excluded.is_manager,
          display_name = coalesce(excluded.display_name, public.family_users.display_name);
    delete from public.family_invites where family_id = r.family_id and email = v_email;
  end loop;
end $$;
revoke all on function public.accept_invite() from public;
grant execute on function public.accept_invite() to authenticated;

-- La familia nunca se queda sin administrador
create or replace function public.guard_last_admin()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if (tg_op = 'UPDATE' and old.is_admin and not new.is_admin) or (tg_op = 'DELETE' and old.is_admin) then
    if not exists (select 1 from public.family_users
                   where family_id = old.family_id and is_admin and user_id <> old.user_id) then
      raise exception 'La familia debe tener al menos un administrador';
    end if;
  end if;
  return coalesce(new, old);
end $$;

drop trigger if exists family_users_guard on public.family_users;
create trigger family_users_guard
  before update or delete on public.family_users
  for each row execute function public.guard_last_admin();

-- Quién y cuándo editó por última vez (se reutiliza en los siguientes módulos)
create or replace function public.touch_row()
returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  new.updated_by := auth.jwt() ->> 'email';
  return new;
end $$;

drop trigger if exists people_touch on public.people;
create trigger people_touch
  before insert or update on public.people
  for each row execute function public.touch_row();

-- ---------------------------------------------------------------------
-- Seguridad por filas (RLS)
-- ---------------------------------------------------------------------
alter table public.families       enable row level security;
alter table public.family_users   enable row level security;
alter table public.family_invites enable row level security;
alter table public.people         enable row level security;

-- families
drop policy if exists families_select on public.families;
drop policy if exists families_update on public.families;
create policy families_select on public.families for select to authenticated using (public.is_family_member(id));
create policy families_update on public.families for update to authenticated
  using (public.is_family_admin(id)) with check (public.is_family_admin(id));

-- family_users (se crean solo con accept_invite)
drop policy if exists fu_select on public.family_users;
drop policy if exists fu_update on public.family_users;
drop policy if exists fu_delete on public.family_users;
create policy fu_select on public.family_users for select to authenticated using (public.is_family_member(family_id));
create policy fu_update on public.family_users for update to authenticated
  using (public.is_family_admin(family_id)) with check (public.is_family_admin(family_id));
create policy fu_delete on public.family_users for delete to authenticated
  using (public.is_family_admin(family_id) and user_id <> auth.uid());

-- family_invites (solo administradores)
drop policy if exists fi_all on public.family_invites;
create policy fi_all on public.family_invites for all to authenticated
  using (public.is_family_admin(family_id)) with check (public.is_family_admin(family_id));

-- people: todos los miembros leen; los gerentes escriben
drop policy if exists people_select on public.people;
drop policy if exists people_insert on public.people;
drop policy if exists people_update on public.people;
drop policy if exists people_delete on public.people;
create policy people_select on public.people for select to authenticated using (public.is_family_member(family_id));
create policy people_insert on public.people for insert to authenticated with check (public.is_family_manager(family_id));
create policy people_update on public.people for update to authenticated
  using (public.is_family_manager(family_id)) with check (public.is_family_manager(family_id));
create policy people_delete on public.people for delete to authenticated using (public.is_family_manager(family_id));
