-- =====================================================================
-- App familiar · Fase 2b · Avisos al celular (push)
-- Ejecuta en Supabase > SQL Editor DESPUÉS de crear la función send-reminders.
-- =====================================================================

-- Celulares con avisos activados (cada usuario maneja los suyos)
create table if not exists public.push_subscriptions (
  endpoint    text primary key,
  user_id     uuid not null default auth.uid() references auth.users(id) on delete cascade,
  family_id   uuid not null references public.families(id) on delete cascade,
  p256dh      text not null,
  auth        text not null,
  user_agent  text,
  created_at  timestamptz not null default now()
);
alter table public.push_subscriptions enable row level security;
drop policy if exists ps_own on public.push_subscriptions;
create policy ps_own on public.push_subscriptions for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid() and public.is_family_member(family_id));
grant select, insert, update, delete on public.push_subscriptions to authenticated;

-- Registro de avisos ya enviados (para no repetirlos). Solo la función lo usa.
create table if not exists public.notification_log (
  key        text primary key,
  family_id  uuid references public.families(id) on delete cascade,
  sent_at    timestamptz not null default now()
);
alter table public.notification_log enable row level security;

-- Llaves privadas: solo la función las lee (sin políticas = nadie más)
create table if not exists public.app_secrets (
  key   text primary key,
  value text not null
);
alter table public.app_secrets enable row level security;
revoke all on public.app_secrets from anon, authenticated;

-- Configuración pública que la app sí puede leer (la llave pública de avisos)
create table if not exists public.public_config (
  key   text primary key,
  value text not null
);
alter table public.public_config enable row level security;
drop policy if exists pc_read on public.public_config;
create policy pc_read on public.public_config for select to authenticated using (true);
grant select on public.public_config to authenticated;

-- Contraseña interna entre el programador de tareas y la función (se genera sola)
insert into public.app_secrets (key, value)
values ('cron_secret', encode(gen_random_bytes(24), 'hex'))
on conflict (key) do nothing;

-- Programador: llama a la función cada 5 minutos
create extension if not exists pg_net with schema extensions;
create extension if not exists pg_cron with schema pg_catalog;

select cron.schedule(
  'enviar-avisos',
  '*/5 * * * *',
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
