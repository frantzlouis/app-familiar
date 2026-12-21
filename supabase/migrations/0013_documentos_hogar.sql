-- =====================================================================
-- App familiar · Fase 7 · Documentos (archivos privados) y Hogar y pertenencias
-- Ejecuta en Supabase > SQL Editor.
-- =====================================================================

-- ---------- Almacén privado de archivos ----------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('documentos', 'documentos', false, 20971520,
        array['application/pdf','image/jpeg','image/png','image/webp','image/heic','image/heif'])
on conflict (id) do nothing;

-- Cada archivo vive en una carpeta con el id de la familia: <family_id>/<archivo>
drop policy if exists docs_read on storage.objects;
drop policy if exists docs_insert on storage.objects;
drop policy if exists docs_update on storage.objects;
drop policy if exists docs_delete on storage.objects;
create policy docs_read on storage.objects for select to authenticated
  using (bucket_id = 'documentos' and public.is_family_member(((storage.foldername(name))[1])::uuid));
create policy docs_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'documentos' and public.is_family_manager(((storage.foldername(name))[1])::uuid));
create policy docs_update on storage.objects for update to authenticated
  using (bucket_id = 'documentos' and public.is_family_manager(((storage.foldername(name))[1])::uuid));
create policy docs_delete on storage.objects for delete to authenticated
  using (bucket_id = 'documentos' and public.is_family_manager(((storage.foldername(name))[1])::uuid));

-- ---------- Documentos ----------
create table if not exists public.documents (
  id           uuid primary key default gen_random_uuid(),
  family_id    uuid not null references public.families(id) on delete cascade,
  title        text not null,
  category     text not null default 'otro'
               check (category in ('salud','personales','trabajo','financieros','casa_auto','escuela','otro')),
  tags         text[] not null default '{}',
  person_id    uuid references public.people(id) on delete set null,
  file_path    text,
  file_name    text,
  mime         text,
  size_bytes   bigint,
  issue_date   date,
  expiry_date  date,
  notes        text,
  event_id     uuid references public.events(id) on delete set null,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  updated_by   text
);

-- ---------- Hogar y pertenencias ----------
create table if not exists public.belongings (
  id              uuid primary key default gen_random_uuid(),
  family_id       uuid not null references public.families(id) on delete cascade,
  name            text not null,
  category        text not null default 'otro'
                  check (category in ('vehiculo','electrodomestico','muebles','electronica','oficina','herramienta','otro')),
  brand           text,
  model           text,
  location        text,                                 -- dónde está: cocina, oficina…
  purchase_date   date,
  price           numeric(14,2),
  store           text,
  warranty_until  date,
  document_id     uuid references public.documents(id) on delete set null,   -- factura o garantía
  plate_digit     int check (plate_digit between 0 and 9),                  -- último dígito de la placa (vehículos)
  notes           text,
  event_id        uuid references public.events(id) on delete set null,      -- aviso de fin de garantía
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  updated_by      text
);

create table if not exists public.maintenance (
  id            uuid primary key default gen_random_uuid(),
  family_id     uuid not null references public.families(id) on delete cascade,
  belonging_id  uuid references public.belongings(id) on delete cascade,
  title         text not null,
  kind          text not null default 'servicio'
                check (kind in ('servicio','verificacion','refrendo','seguro','limpieza','otro')),
  due_date      date not null,
  repeat        text not null default 'none' check (repeat in ('none','monthly','yearly')),
  notes         text,
  event_id      uuid references public.events(id) on delete set null,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  updated_by    text
);

do $$
declare t text;
begin
  foreach t in array array['documents','belongings','maintenance'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists %I on public.%I', t || '_select', t);
    execute format('drop policy if exists %I on public.%I', t || '_write', t);
    execute format('create policy %I on public.%I for select to authenticated using (public.is_family_member(family_id))', t || '_select', t);
    execute format('create policy %I on public.%I for all to authenticated using (public.is_family_manager(family_id)) with check (public.is_family_manager(family_id))', t || '_write', t);
    execute format('drop trigger if exists %I on public.%I', t || '_touch', t);
    execute format('create trigger %I before insert or update on public.%I for each row execute function public.touch_row()', t || '_touch', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated, service_role', t);
  end loop;
end $$;
