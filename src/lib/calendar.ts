import type { Person } from './types';
import { addDays, diffDays } from './creighton';

export type Repeat = 'none' | 'weekly' | 'monthly' | 'yearly';

export type EventRow = {
  id: string;
  family_id: string;
  title: string;
  kind: string;
  start_date: string;
  all_day: boolean;
  start_time: string | null;
  end_time: string | null;
  leave_time: string | null;
  location: string | null;
  notes: string | null;
  person_ids: string[];
  repeat: Repeat;
  reminders: number[];
  updated_by?: string | null;
};

// [valor, etiqueta, color]
export const KINDS: [string, string, string][] = [
  ['compromiso', 'Compromiso', '#5B3E8F'],
  ['cita', 'Cita médica', '#B3261E'],
  ['escuela', 'Escuela', '#8A5A00'],
  ['pago', 'Pago', '#1F6B4F'],
  ['viaje', 'Viaje', '#2D5B8A'],
  ['otro', 'Otro', '#55626B']
];
export const BIRTHDAY: [string, string, string] = ['cumple', 'Cumpleaños', '#B4235A'];
export const kindInfo = (k: string) => (k === 'cumple' ? BIRTHDAY : KINDS.find(x => x[0] === k) ?? KINDS[5]);

export const REPEATS: [Repeat, string][] = [['none', 'No se repite'], ['weekly', 'Cada semana'], ['monthly', 'Cada mes'], ['yearly', 'Cada año']];
export const REMINDERS: [number, string][] = [[43200, '1 mes antes'], [10080, '1 semana antes'], [4320, '3 días antes'], [1440, '1 día antes'], [120, '2 horas antes'], [30, '30 min antes']];

export const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
export const WEEKDAYS = ['L', 'M', 'M', 'J', 'V', 'S', 'D'];

const pad = (n: number) => String(n).padStart(2, '0');
export const ymd = (y: number, m: number, d: number) => `${y}-${pad(m)}-${pad(d)}`;
export const daysInMonth = (y: number, m: number) => new Date(y, m, 0).getDate();
export const hm = (t: string | null) => (t ? t.slice(0, 5) : null);

export type Occurrence = {
  key: string;
  date: string;
  title: string;
  kind: string;
  color: string;
  time: string | null;      // "10:00" o null si es de todo el día
  event?: EventRow;
  person?: Person;
};

function* dates(e: { start_date: string; repeat: Repeat }, from: string, to: string): Generator<string> {
  const [y, m, d] = e.start_date.split('-').map(Number);
  const [fy] = from.split('-').map(Number);
  const [ty] = to.split('-').map(Number);
  if (e.repeat === 'none') { if (e.start_date >= from && e.start_date <= to) yield e.start_date; return; }
  if (e.repeat === 'weekly') {
    let cur = e.start_date;
    if (cur < from) cur = addDays(cur, Math.ceil(diffDays(cur, from) / 7) * 7);
    while (cur <= to) { yield cur; cur = addDays(cur, 7); }
    return;
  }
  if (e.repeat === 'monthly') {
    const [fyy, fmm] = from.split('-').map(Number);
    for (let yy = fyy, mm = fmm; ymd(yy, mm, 1) <= to; mm === 12 ? (yy++, mm = 1) : mm++) {
      const date = ymd(yy, mm, Math.min(d, daysInMonth(yy, mm)));
      if (date >= e.start_date && date >= from && date <= to) yield date;
    }
    return;
  }
  for (let yy = fy; yy <= ty; yy++) { // yearly
    const date = ymd(yy, m, Math.min(d, daysInMonth(yy, m)));
    if (date >= e.start_date && date >= from && date <= to) yield date;
  }
}

export function occurrences(events: EventRow[], people: Person[], from: string, to: string): Occurrence[] {
  const out: Occurrence[] = [];
  for (const e of events) {
    const [, , color] = kindInfo(e.kind);
    for (const date of dates(e, from, to)) {
      out.push({ key: e.id + date, date, title: e.title, kind: e.kind, color, time: e.all_day ? null : hm(e.start_time), event: e });
    }
  }
  for (const p of people) {
    if (!p.birth_date) continue;
    const by = Number(p.birth_date.slice(0, 4));
    for (const date of dates({ start_date: p.birth_date, repeat: 'yearly' }, from, to)) {
      const age = Number(date.slice(0, 4)) - by;
      out.push({ key: p.id + date, date, title: `Cumpleaños de ${p.nickname || p.full_name} (${age})`, kind: 'cumple', color: BIRTHDAY[2], time: null, person: p });
    }
  }
  return out.sort((a, b) => a.date.localeCompare(b.date) || (a.time ?? '').localeCompare(b.time ?? ''));
}
