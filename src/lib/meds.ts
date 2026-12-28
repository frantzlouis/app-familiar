// Horarios de tomas de una receta. Las horas se manejan como "hora local" sin zona,
// usando milisegundos UTC como si fueran locales (igual que en la función de avisos).
export type Med = {
  id: string;
  person_id: string;
  medication: string;
  dose: string | null;
  every_hours: number;
  start_date: string;
  start_time: string;
  duration_value: number | null;
  duration_unit: 'dias' | 'semanas' | 'meses' | 'continuo';
  end_at: string | null;
  notify_before: number;
  prescribed_by: string | null;
  notes: string | null;
  active: boolean;
};

const pad = (n: number) => String(n).padStart(2, '0');

// "2026-12-28" + "08:00" → ms
export const localMs = (date: string, time: string) => {
  const [y, m, d] = date.split('-').map(Number);
  const [h, mi] = time.split(':').map(Number);
  return Date.UTC(y, m - 1, d, h, mi);
};
// "2027-01-04T08:00:00" → ms
export const isoMs = (s: string) => localMs(s.slice(0, 10), s.slice(11, 16));
// ms → "2026-12-28T08:00:00" (formato de dose_at)
export const msIso = (t: number) => { const x = new Date(t); return `${x.getUTCFullYear()}-${pad(x.getUTCMonth() + 1)}-${pad(x.getUTCDate())}T${pad(x.getUTCHours())}:${pad(x.getUTCMinutes())}:00`; };
export const msTime = (t: number) => { const x = new Date(t); return `${pad(x.getUTCHours())}:${pad(x.getUTCMinutes())}`; };
export const msDate = (t: number) => msIso(t).slice(0, 10);

// "Ahora" en hora local de Ciudad de México (UTC-6, sin horario de verano)
export const nowLocalMs = () => Date.now() - 6 * 3600 * 1000;

// Tomas entre [from, to)
export function dosesBetween(m: Med, from: number, to: number): number[] {
  const start = localMs(m.start_date, m.start_time.slice(0, 5));
  const step = Number(m.every_hours) * 3600 * 1000;
  const end = m.end_at ? isoMs(m.end_at) : Infinity;
  if (!(step > 0)) return [];
  const out: number[] = [];
  let t = start + Math.max(0, Math.ceil((from - start) / step)) * step;
  for (; t < to && t < end && out.length < 500; t += step) out.push(t);
  return out;
}

export const nextDose = (m: Med, after: number) => dosesBetween(m, after, after + 400 * 24 * 3600 * 1000)[0] ?? null;

export const EVERY: [string, string][] = [
  ['1', 'Cada hora'], ['2', 'Cada 2 horas'], ['3', 'Cada 3 horas'], ['4', 'Cada 4 horas'], ['6', 'Cada 6 horas'],
  ['8', 'Cada 8 horas'], ['12', 'Cada 12 horas'], ['24', 'Una vez al día'], ['48', 'Cada 2 días'], ['168', 'Una vez a la semana']
];
export const UNITS: [string, string][] = [['dias', 'Días'], ['semanas', 'Semanas'], ['meses', 'Meses'], ['continuo', 'Uso continuo (sin fin)']];
export const BEFORE: [string, string][] = [['0', 'A la hora exacta'], ['2', '2 minutos antes'], ['5', '5 minutos antes'], ['10', '10 minutos antes'], ['15', '15 minutos antes'], ['30', '30 minutos antes']];

export const everyLabel = (h: number) => EVERY.find(e => Number(e[0]) === Number(h))?.[1] ?? `Cada ${Number(h)} horas`;
export const durationLabel = (m: Med) => m.duration_unit === 'continuo' || !m.duration_value ? 'Uso continuo'
  : `${m.duration_value} ${m.duration_unit === 'dias' ? (m.duration_value === 1 ? 'día' : 'días') : m.duration_unit === 'semanas' ? (m.duration_value === 1 ? 'semana' : 'semanas') : (m.duration_value === 1 ? 'mes' : 'meses')}`;
