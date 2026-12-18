# App familiar · Fase 0

Base de la app familiar: acceso por código de correo, familia, usuarios con roles, personas de la familia (cercana y grande, con cumpleaños) y el menú de módulos. Todo gratis: **GitHub Pages + Supabase (plan gratuito)**, instalable en iPhone y Android.

## Qué incluye

| Pantalla | Qué hace |
|---|---|
| Acceso | Correo → código → dentro. Funciona dentro de la app instalada en iPhone |
| Inicio | Saludo, roles, próximos 3 cumpleaños y los 10 módulos ("Próximamente · Fase N") |
| Personas | Familia cercana y familia grande: parentesco, fecha de nacimiento, cuándo cumple y cuántos |
| Usuarios y roles | Solo Administrador: invitar por correo, marcar Administrador / Gerente, quitar acceso |

**Roles**
- **Administrador:** maneja usuarios, roles y ajustes.
- **Gerente:** agrega, modifica y elimina en todos los módulos.
- Un usuario sin ningún rol solo puede ver.
- La base de datos impide que la familia se quede sin administrador.

## 1. Supabase (una sola vez)

1. En tu proyecto de Supabase (puede ser el mismo de la demo de Creighton; las tablas no chocan): **SQL Editor → New query**, pega `supabase/migrations/0001_base.sql` y ejecútalo.
2. Abre `supabase/seed.sql`, cambia el nombre de la familia y los **dos correos**, y ejecútalo **una sola vez**.
3. **Authentication → Emails → Templates → Magic Link**: el correo debe mostrar el código. Agrega, por ejemplo:
   ```html
   <h2>Tu código para la app familiar</h2>
   <p style="font-size:26px"><b>{{ .Token }}</b></p>
   ```
4. **Project Settings → API**: copia la *Project URL* y la *anon / publishable key*.

> Las invitaciones se convierten en usuarios automáticamente: cuando cada uno entra por primera vez con su correo, la app lo une a la familia con sus roles.

## 2. Probar en tu computadora (opcional)

```bash
cp .env.example .env.local   # pega ahí la URL y la llave
npm install
npm run dev                  # abre http://localhost:5173
```

## 3. Publicar con GitHub Pages

1. Crea un repositorio llamado, por ejemplo, `app-familiar` y sube todo el contenido de esta carpeta (incluida `.github/`).
   - GitHub Pages gratis requiere repositorio **público**. El código queda visible, pero los datos no: viven en Supabase, protegidos por RLS. No subas nunca `.env.local` ni la llave `service_role`.
2. **Settings → Secrets and variables → Actions → New repository secret**:
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_ANON_KEY`
3. **Settings → Pages → Build and deployment → Source: GitHub Actions**.
4. Haz un push a `main` (o en **Actions** ejecuta "Publicar en GitHub Pages"). En 1–2 minutos queda en
   `https://TU_USUARIO.github.io/app-familiar/`.
5. En Supabase, **Authentication → URL Configuration → Site URL**: pon esa misma dirección.

Cada push a `main` vuelve a publicar la app; los celulares toman la nueva versión solos.

## 4. Instalar en los celulares

- **iPhone (Safari):** abre la dirección → Compartir → *Agregar a pantalla de inicio*.
- **Android (Chrome):** abre la dirección → menú ⋮ → *Instalar app*.

## Estructura

```
supabase/migrations/0001_base.sql   tablas, funciones y seguridad (RLS)
supabase/seed.sql                   familia e invitaciones iniciales
src/lib/                            conexión, sesión y roles, fechas, tipos
src/pages/                          Acceso, Inicio, Personas, Usuarios
src/modules.ts                      catálogo de módulos (se activan por fase)
.github/workflows/deploy.yml        compila y publica en GitHub Pages
```

## Siguiente: Fase 1 (Creighton)

Tabla `creighton_entries` con `family_id` y las mismas reglas de seguridad, pantallas de registro y gráfica en React, y migración de los datos de la demo, si hay alguno.
