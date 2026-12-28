// Supabase Edge Function: send-reminders
// - Llamada cada 5 minutos por pg_cron (encabezado x-cron-secret): envía los avisos que tocan.
// - Llamada desde la app con { test: true } (sesión del usuario): envía un aviso de prueba a sus celulares.
// La primera vez que corre genera solas las llaves de avisos (VAPID).
import { createClient } from 'npm:@supabase/supabase-js@2';
import webpush from 'npm:web-push@3.6.7';

const APP_URL = 'https://frantzlouis.github.io/app-familiar/';
const TZ_OFFSET_HOURS = -6;            // Ciudad de México (sin horario de verano)
const WINDOW_MS = 20 * 60 * 1000;      // tolerancia hacia atrás: no se pierde un aviso si una corrida falla

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-cron-secret',
  'Access-Control-Allow-Methods': 'POST, OPTIONS'
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
  auth: { persistSession: false }
});

async function secret(key: string): Promise<string | null> {
  const { data } = await db.from('app_secrets').select('value').eq('key', key).maybeSingle();
  return data?.value ?? null;
}

async function setupVapid() {
  let pub = (await db.from('public_config').select('value').eq('key', 'vapid_public_key').maybeSingle()).data?.value as string | undefined;
  let priv = await secret('vapid_private_key');
  if (!pub || !priv) {
    const k = webpush.generateVAPIDKeys();
    pub = k.publicKey; priv = k.privateKey;
    await db.from('app_secrets').upsert({ key: 'vapid_private_key', value: priv });
    await db.from('public_config').upsert({ key: 'vapid_public_key', value: pub });
  }
  webpush.setVapidDetails(APP_URL, pub, priv);
}

type Sub = { endpoint: string; p256dh: string; auth: string };
async function push(subs: Sub[], payload: Record<string, string>): Promise<number> {
  let ok = 0;
  for (const s of subs) {
    try {
      await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, JSON.stringify(payload), { TTL: 3600 });
      ok++;
    } catch (e) {
      const code = (e as { statusCode?: number }).statusCode;
      if (code === 404 || code === 410) await db.from('push_subscriptions').delete().eq('endpoint', s.endpoint);
      else console.error('push error', code, (e as Error).message);
    }
  }
  return ok;
}

// ---------- Fechas en hora local ----------
const pad = (n: number) => String(n).padStart(2, '0');
const ymd = (y: number, m: number, d: number) => `${y}-${pad(m)}-${pad(d)}`;
const dim = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate();
const addDays = (s: string, n: number) => { const [y, m, d] = s.split('-').map(Number); const t = new Date(Date.UTC(y, m - 1, d + n)); return ymd(t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate()); };
const diffDays = (a: string, b: string) => { const p = (s: string) => { const [y, m, d] = s.split('-').map(Number); return Date.UTC(y, m - 1, d); }; return Math.round((p(b) - p(a)) / 864e5); };
// instante UTC (ms) de una fecha y hora locales
const localToUtc = (date: string, time: string) => {
  const [y, m, d] = date.split('-').map(Number); const [h, mi] = time.split(':').map(Number);
  return Date.UTC(y, m - 1, d, h, mi) - TZ_OFFSET_HOURS * 3600 * 1000;
};
const localToday = () => { const t = new Date(Date.now() + TZ_OFFSET_HOURS * 3600 * 1000); return ymd(t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate()); };

function* dates(start: string, repeat: string, from: string, to: string): Generator<string> {
  const [y, m, d] = start.split('-').map(Number);
  if (repeat === 'none') { if (start >= from && start <= to) yield start; return; }
  if (repeat === 'weekly') {
    let cur = start;
    if (cur < from) cur = addDays(cur, Math.ceil(diffDays(cur, from) / 7) * 7);
    while (cur <= to) { yield cur; cur = addDays(cur, 7); }
    return;
  }
  const [fy, fm] = from.split('-').map(Number);
  const [ty] = to.split('-').map(Number);
  if (repeat === 'monthly') {
    for (let yy = fy, mm = fm, i = 0; i < 3; i++, mm === 12 ? (yy++, mm = 1) : mm++) {
      const dt = ymd(yy, mm, Math.min(d, dim(yy, mm)));
      if (dt >= start && dt >= from && dt <= to) yield dt;
    }
    return;
  }
  for (let yy = fy; yy <= ty; yy++) {
    const dt = ymd(yy, m, Math.min(d, dim(yy, m)));
    if (dt >= start && dt >= from && dt <= to) yield dt;
  }
}

const when = (min: number) => ({ 43200: 'En un mes', 10080: 'En una semana', 4320: 'En 3 días', 1440: 'Mañana', 120: 'En 2 horas', 30: 'En 30 minutos' } as Record<number, string>)[min] ?? `En ${Math.round(min / 1440)} días`;
const hm = (t: string | null) => (t ? t.slice(0, 5) : null);

type Notice = { key: string; family_id: string; at: number; title: string; body: string; url: string; tag?: string; user_ids?: string[] };

// Tareas de la casa: avisos a las 9:00, 14:00 y 19:00 mientras haya tareas del día sin marcar como hechas
const CHORE_SLOTS = ['09:00', '14:00', '19:00'];
const weekdayOf = (s: string) => { const [y, m, d] = s.split('-').map(Number); return (new Date(Date.UTC(y, m - 1, d)).getUTCDay() + 6) % 7; };
type ChoreRow = { id: string; family_id: string; title: string; person_ids: string[]; repeat: string; weekdays: number[]; start_date: string; active: boolean };
function choreDueOn(c: ChoreRow, date: string): boolean {
  if (!c.active || date < c.start_date) return false;
  switch (c.repeat) {
    case 'none': return date === c.start_date;
    case 'daily': return true;
    case 'weekdays': return weekdayOf(date) < 5;
    case 'weekly': return (c.weekdays?.length ? c.weekdays : [weekdayOf(c.start_date)]).includes(weekdayOf(date));
    case 'monthly': {
      const [y, m, d] = date.split('-').map(Number);
      return d === Math.min(Number(c.start_date.slice(8)), dim(y, m));
    }
  }
  return false;
}

async function choreNotices(now: number): Promise<Notice[]> {
  const today = localToday();
  const slot = CHORE_SLOTS.filter(t => { const at = localToUtc(today, t); return at <= now && at > now - WINDOW_MS; })[0];
  if (!slot) return [];
  const [{ data: chores }, { data: done }, { data: people }] = await Promise.all([
    db.from('chores').select('id, family_id, title, person_ids, repeat, weekdays, start_date, active').eq('active', true),
    db.from('chore_done').select('chore_id').eq('occ_date', today),
    db.from('people').select('id, user_id, nickname, full_name')
  ]);
  const doneSet = new Set((done ?? []).map((d: { chore_id: string }) => d.chore_id));
  const userOf = new Map((people ?? []).map((p: { id: string; user_id: string | null }) => [p.id, p.user_id]));
  // Agrupar por familia y por usuario responsable ('' = sin responsable con usuario → toda la familia)
  const groups = new Map<string, { family_id: string; user: string; titles: string[] }>();
  for (const c of (chores ?? []) as ChoreRow[]) {
    if (doneSet.has(c.id) || !choreDueOn(c, today)) continue;
    // Cada responsable con usuario recibe su aviso; sin responsables con usuario → toda la familia
    const users = [...new Set((c.person_ids ?? []).map(id => userOf.get(id)).filter((u): u is string => !!u))];
    for (const user of users.length ? users : ['']) {
      const k = `${c.family_id}|${user}`;
      if (!groups.has(k)) groups.set(k, { family_id: c.family_id, user, titles: [] });
      groups.get(k)!.titles.push(c.title);
    }
  }
  const out: Notice[] = [];
  for (const g of groups.values()) {
    const n = g.titles.length;
    out.push({
      key: `tareas|${g.family_id}|${g.user || 'todos'}|${today}|${slot}`, family_id: g.family_id, at: localToUtc(today, slot),
      title: n === 1 ? 'Tienes 1 tarea pendiente hoy' : `Tienes ${n} tareas pendientes hoy`,
      body: g.titles.slice(0, 4).join(' · ') + (n > 4 ? ` y ${n - 4} más` : '') + '. Márcala como hecha para dejar de recibir avisos.',
      url: `${APP_URL}#/tareas`, tag: `tareas-${today}`, user_ids: g.user ? [g.user] : []
    });
  }
  return out;
}

// Recetas: aviso unos minutos antes de cada toma (a la persona si usa la app; si no, a toda la familia)
type MedRow = { id: string; family_id: string; person_id: string; medication: string; dose: string | null; every_hours: number; start_date: string; start_time: string; end_at: string | null; notify_before: number };
const MED_WINDOW_MS = 10 * 60 * 1000;   // si una corrida falla, el aviso sale en la siguiente (hasta 10 min tarde)
async function medNotices(now: number): Promise<Notice[]> {
  const { data: meds } = await db.from('health_meds').select('id, family_id, person_id, medication, dose, every_hours, start_date, start_time, end_at, notify_before').eq('active', true);
  if (!meds?.length) return [];
  const { data: people } = await db.from('people').select('id, user_id, nickname, full_name');
  const pmap = new Map((people ?? []).map((p: { id: string; user_id: string | null; nickname: string | null; full_name: string }) => [p.id, p]));
  const nowLocal = now + TZ_OFFSET_HOURS * 3600 * 1000;   // ms "locales"
  const fmt = (t: number) => { const x = new Date(t); return { date: ymd(x.getUTCFullYear(), x.getUTCMonth() + 1, x.getUTCDate()), time: `${pad(x.getUTCHours())}:${pad(x.getUTCMinutes())}` }; };
  const out: Notice[] = [];
  for (const m of meds as MedRow[]) {
    const step = Number(m.every_hours) * 3600 * 1000;
    if (!(step > 0)) continue;
    const before = (m.notify_before ?? 5) * 60000;
    const start = localToUtc(m.start_date, hm(m.start_time)!) + TZ_OFFSET_HOURS * 3600 * 1000;   // ms locales
    const end = m.end_at ? localToUtc(m.end_at.slice(0, 10), m.end_at.slice(11, 16)) + TZ_OFFSET_HOURS * 3600 * 1000 : Infinity;
    // tomas cuyo aviso cae en los últimos 10 minutos
    const from = nowLocal + before - MED_WINDOW_MS, to = nowLocal + before;
    for (let t = start + Math.max(0, Math.ceil((from - start) / step)) * step; t <= to && t < end; t += step) {
      const { date, time } = fmt(t);
      const p = pmap.get(m.person_id);
      const name = p ? (p.nickname || p.full_name) : '';
      out.push({
        key: `med|${m.id}|${date}T${time}`, family_id: m.family_id, at: localToUtc(date, time) - before,
        title: `💊 ${m.notify_before ? `En ${m.notify_before} min` : 'Ahora'}: ${m.medication}${name ? ` — ${name}` : ''}`,
        body: [m.dose, `Toma de las ${time}`].filter(Boolean).join(' · '),
        url: `${APP_URL}#/salud`, tag: `med-${m.id}`, user_ids: p?.user_id ? [p.user_id] : [],
        dose_at: `${date}T${time}:00`, med_id: m.id
      } as Notice);
    }
  }
  // No avisar si la toma ya se marcó como tomada
  const ids = [...new Set(out.map(n => (n as Notice & { med_id: string }).med_id))];
  if (!ids.length) return out;
  const { data: taken } = await db.from('health_med_doses').select('med_id, dose_at').in('med_id', ids);
  const tk = new Set((taken ?? []).map((r: { med_id: string; dose_at: string }) => `${r.med_id}|${r.dose_at.slice(0, 16)}`));
  return out.filter(n => !tk.has(`${(n as Notice & { med_id: string }).med_id}|${(n as Notice & { dose_at: string }).dose_at.slice(0, 16)}`) && n.at <= now && n.at > now - MED_WINDOW_MS);
}

// Cola de avisos inmediatos (tarea asignada, agregado a un evento, cambios en Creighton)
type QueueRow = { id: number; family_id: string; user_ids: string[]; exclude_user: string | null; title: string; body: string | null; url: string | null; tag: string | null };
async function processQueue(): Promise<number> {
  const { data } = await db.from('notify_queue').update({ sent_at: new Date().toISOString() }).is('sent_at', null).select('*');
  const rows = ((data ?? []) as QueueRow[]).sort((a, b) => a.id - b.id);
  // Varios avisos con la misma etiqueta para las mismas personas (por ejemplo, una importación) se juntan en uno
  const groups = new Map<string, QueueRow[]>();
  for (const r of rows) {
    const k = `${r.family_id}|${r.tag ?? r.id}|${[...r.user_ids].sort().join(',')}|${r.exclude_user ?? ''}`;
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k)!.push(r);
  }
  let sent = 0;
  for (const list of groups.values()) {
    const last = list[list.length - 1];
    let q = db.from('push_subscriptions').select('endpoint, p256dh, auth, user_id').eq('family_id', last.family_id);
    if (last.user_ids.length) q = q.in('user_id', last.user_ids);
    const { data: subs } = await q;
    const targets = (subs ?? []).filter((s: { user_id: string }) => s.user_id !== last.exclude_user);
    const body = (last.body ?? '') + (list.length > 1 ? ` (y ${list.length - 1} cambio${list.length > 2 ? 's' : ''} más)` : '');
    sent += await push(targets, { title: last.title, body, url: last.url ?? APP_URL, tag: last.tag ?? `cola-${last.id}` });
  }
  return sent;
}

// Creighton: desde la hora indicada, avisa cada N minutos hasta que exista el registro de hoy
async function creightonNotices(now: number): Promise<Notice[]> {
  const { data: settings } = await db.from('creighton_settings').select('*').eq('remind', true);
  if (!settings?.length) return [];
  const today = localToday();
  const local = new Date(now + TZ_OFFSET_HOURS * 3600 * 1000);
  const nowMin = local.getUTCHours() * 60 + local.getUTCMinutes();
  const toMin = (t: string) => { const [h, m] = t.split(':').map(Number); return h * 60 + m; };
  const out: Notice[] = [];
  for (const s of settings) {
    const start = toMin(s.remind_time), end = toMin(s.until_time), every = s.every_min || 5;
    if (nowMin < start || nowMin > end) continue;
    const { count } = await db.from('creighton_entries').select('id', { count: 'exact', head: true })
      .eq('family_id', s.family_id).eq('entry_date', today);
    if (count) continue;  // ya registrado
    const slot = start + Math.floor((nowMin - start) / every) * every;
    const hhmm = `${pad(Math.floor(slot / 60))}:${pad(slot % 60)}`;
    const first = slot === start;
    out.push({
      key: `crei|${s.family_id}|${today}|${hhmm}`, family_id: s.family_id, at: localToUtc(today, hhmm),
      title: first ? 'Creighton: registra la observación de hoy' : 'Recordatorio: falta la observación de hoy',
      body: `Toca para registrarla. Te avisaré cada ${every} minutos hasta que quede guardada.`,
      url: `${APP_URL}#/creighton`, tag: `creighton-${today}`, user_ids: s.user_ids ?? []
    });
  }
  return out;
}

async function dueNotices(now: number): Promise<Notice[]> {
  const from = addDays(localToday(), -1);
  const to = addDays(localToday(), 32);  // cubre el aviso de "1 mes antes"
  const out: Notice[] = [];

  const { data: events } = await db.from('events').select('*');
  // Fechas ya marcadas como pagadas/hechas: no se avisan
  const { data: doneRows } = await db.from('event_done').select('event_id, occ_date');
  const done = new Set((doneRows ?? []).map((r: { event_id: string; occ_date: string }) => `${r.event_id}|${r.occ_date}`));
  for (const e of events ?? []) {
    const base = e.all_day ? '09:00' : (hm(e.start_time) ?? '09:00');
    const detail = [e.all_day ? 'Todo el día' : hm(e.start_time), e.leave_time ? `Salir ${hm(e.leave_time)}` : null, e.location].filter(Boolean).join(' · ');
    for (const date of dates(e.start_date, e.repeat, from, to)) {
      if (done.has(`${e.id}|${date}`)) continue;
      const start = localToUtc(date, base);
      for (const min of (e.reminders ?? []) as number[]) {
        out.push({ key: `ev|${e.id}|${date}|${min}`, family_id: e.family_id, at: start - min * 60000, title: `${when(min)}: ${e.title}`, body: detail, url: `${APP_URL}#/calendario` });
      }
      if (e.leave_time) {
        out.push({ key: `ev|${e.id}|${date}|salida`, family_id: e.family_id, at: localToUtc(date, hm(e.leave_time)!), title: `Hora de salir: ${e.title}`, body: [hm(e.start_time) ? `Empieza ${hm(e.start_time)}` : null, e.location].filter(Boolean).join(' · '), url: `${APP_URL}#/calendario` });
      }
    }
  }

  const { data: people } = await db.from('people').select('id, family_id, full_name, nickname, birth_date').not('birth_date', 'is', null);
  for (const p of people ?? []) {
    const name = p.nickname || p.full_name;
    for (const date of dates(p.birth_date, 'yearly', from, to)) {
      const age = Number(date.slice(0, 4)) - Number(p.birth_date.slice(0, 4));
      out.push({ key: `cumple|${p.id}|${date}|-1`, family_id: p.family_id, at: localToUtc(addDays(date, -1), '09:00'), title: `Mañana cumple ${name}`, body: `Cumple ${age} años`, url: `${APP_URL}#/calendario` });
      out.push({ key: `cumple|${p.id}|${date}|0`, family_id: p.family_id, at: localToUtc(date, '08:00'), title: `Hoy cumple ${name} 🎂`, body: `Cumple ${age} años`, url: `${APP_URL}#/calendario` });
    }
  }
  return out.filter(n => n.at <= now && n.at > now - WINDOW_MS);
}

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  try {
    await setupVapid();
    const body = await req.json().catch(() => ({}));

    // Aviso de prueba desde la app
    if (body?.test) {
      const token = (req.headers.get('Authorization') ?? '').replace('Bearer ', '');
      const { data: { user } } = await db.auth.getUser(token);
      if (!user) return json({ error: 'Sin sesión' }, 401);
      const { data: subs } = await db.from('push_subscriptions').select('endpoint, p256dh, auth').eq('user_id', user.id);
      const sent = await push(subs ?? [], { title: 'Aviso de prueba ✓', body: 'Así te llegarán los avisos de la app familiar.', url: APP_URL, tag: 'prueba' });
      return json({ sent });
    }

    // Corrida programada
    const cron = await secret('cron_secret');
    if (!cron || req.headers.get('x-cron-secret') !== cron) return json({ error: 'No autorizado' }, 401);

    let sent = await processQueue();
    if (body?.queue) return json({ queue: true, sent });

    const now = Date.now();
    const notices = [...await dueNotices(now), ...await creightonNotices(now), ...await choreNotices(now), ...await medNotices(now)];
    for (const n of notices) {
      // Reservar el aviso; si ya existía, otra corrida lo envió
      const { error } = await db.from('notification_log').insert({ key: n.key, family_id: n.family_id });
      if (error) continue;
      let q = db.from('push_subscriptions').select('endpoint, p256dh, auth').eq('family_id', n.family_id);
      if (n.user_ids?.length) q = q.in('user_id', n.user_ids);
      const { data: subs } = await q;
      sent += await push(subs ?? [], { title: n.title, body: n.body, url: n.url, tag: n.tag ?? n.key });
    }
    return json({ due: notices.length, sent });
  } catch (e) {
    console.error(e);
    return json({ error: (e as Error).message }, 500);
  }
});
