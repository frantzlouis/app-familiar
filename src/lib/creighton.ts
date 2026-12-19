// Catálogos y lógica del Modelo Creighton. Las fechas son cadenas YYYY-MM-DD.

export type Entry = {
  id?: string;
  family_id?: string;
  entry_date: string;
  new_cycle: boolean;
  bleeding: string | null;
  mucus: string | null;
  descriptors: string[];
  frequency: string | null;
  sticker: string | null;
  is_peak: boolean;
  intercourse: boolean;
  notes: string | null;
  updated_by?: string | null;
};

export type Option = [value: string, label: string];

export const BLEEDING: Option[] = [['H', 'Abundante'], ['M', 'Moderado'], ['L', 'Ligero'], ['VL', 'Muy ligero'], ['B', 'Café / negro']];
export const MUCUS: Option[] = [
  ['0', 'Seco'], ['2', 'Húmedo sin lubr.'], ['2W', 'Mojado sin lubr.'], ['4', 'Brillante sin lubr.'],
  ['6', 'Pegajoso (~0.5 cm)'], ['8', 'Adherente (1–2 cm)'], ['10', 'Elástico (2.5 cm+)'],
  ['10DL', 'Húmedo con lubr.'], ['10SL', 'Brillante con lubr.'], ['10WL', 'Mojado con lubr.']
];
export const DESC: Option[] = [['C', 'Opaco / blanco'], ['K', 'Transparente'], ['C/K', 'Opaco y transp.'], ['G', 'Gomoso'], ['L', 'Lubricativo'], ['P', 'Pastoso / cremoso'], ['Y', 'Amarillo'], ['B', 'Café / negro'], ['R', 'Rojo']];
export const FREQ: Option[] = [['X1', 'Una vez'], ['X2', 'Dos veces'], ['X3', 'Tres veces'], ['AD', 'Todo el día']];
export const STICKERS: [string, string, string][] = [
  ['roja', 'Roja', 'Sangrado'],
  ['verde', 'Verde', 'Seco'],
  ['blanca_bebe', 'Blanca con bebé', 'Moco'],
  ['verde_bebe', 'Verde con bebé', 'Conteo post-Pico, seco'],
  ['amarilla', 'Amarilla', 'PBI (si la instructora lo indicó)'],
  ['amarilla_bebe', 'Amarilla con bebé', 'Fértil dentro de PBI']
];
const MUCUS_FERTILE = ['6', '8', '10', '10DL', '10SL', '10WL'];

export const emptyEntry = (date: string): Entry => ({
  entry_date: date, new_cycle: false, bleeding: null, mucus: null, descriptors: [],
  frequency: null, sticker: null, is_peak: false, intercourse: false, notes: null
});

// ---------- Fechas ----------
const pad = (n: number) => String(n).padStart(2, '0');
export function todayStr(): string {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
const toUTC = (s: string) => { const [y, m, d] = s.split('-').map(Number); return Date.UTC(y, m - 1, d); };
const fromUTC = (t: number) => { const d = new Date(t); return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`; };
export const addDays = (s: string, n: number) => fromUTC(toUTC(s) + n * 864e5);
export const diffDays = (a: string, b: string) => Math.round((toUTC(b) - toUTC(a)) / 864e5);
export function fmtShort(s: string): string { const [y, m, d] = s.split('-'); return `${d}/${m}/${y.slice(2)}`; }
export function fmtLong(s: string): string {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('es-MX', { weekday: 'long', day: 'numeric', month: 'long' });
}

// ---------- Ciclos ----------
export type Cycle = { start: string; days: string[] };
type Map = Record<string, Entry>;

export function buildCycles(entries: Map): Cycle[] {
  const list = Object.values(entries).sort((a, b) => a.entry_date.localeCompare(b.entry_date));
  if (!list.length) return [];
  const starts = list.filter(e => e.new_cycle).map(e => e.entry_date);
  if (!starts.length || starts[0] > list[0].entry_date) starts.unshift(list[0].entry_date);
  const last = list[list.length - 1].entry_date;
  const t = todayStr();
  const lastDate = last > t ? last : t;
  return starts.map((s, i) => {
    const end = i < starts.length - 1 ? addDays(starts[i + 1], -1) : lastDate;
    const n = Math.min(diffDays(s, end) + 1, 90);
    return { start: s, days: Array.from({ length: n }, (_, k) => addDays(s, k)) };
  });
}

export function cycleOf(entries: Map, date: string): { n: number; day: number } | null {
  const cs = buildCycles(entries);
  for (let i = cs.length - 1; i >= 0; i--) if (date >= cs[i].start) return { n: i + 1, day: diffDays(cs[i].start, date) + 1 };
  return null;
}

// Días después del Pico (1, 2, 3): se calcula, no se guarda
export function peakCount(entries: Map, date: string): number {
  for (let k = 1; k <= 3; k++) {
    if (entries[addDays(date, -k + 1)]?.new_cycle) break;
    if (entries[addDays(date, -k)]?.is_peak) return k;
  }
  return 0;
}

// Sugerencia simple: ustedes siempre confirman la calcomanía
export function suggest(entries: Map, date: string, bleeding: string | null, mucus: string | null): string | null {
  if (bleeding) return 'roja';
  if (!mucus) return null;
  if (MUCUS_FERTILE.includes(mucus)) return 'blanca_bebe';
  const pc = peakCount(entries, date);
  if (pc >= 1 && pc <= 3) return 'verde_bebe';
  return 'verde';
}

export function codeText(e?: Entry): string {
  if (!e) return '';
  const p: string[] = [];
  if (e.bleeding) p.push(e.bleeding);
  const d = (e.descriptors || []).join('');
  if (e.mucus) p.push(e.mucus + d); else if (d) p.push(d);
  if (e.frequency) p.push(e.frequency);
  return p.join(' ');
}

// Convierte cualquier objeto (por ejemplo, del respaldo de la demo) en un registro válido
export function normalize(raw: any): Entry | null {
  if (!raw || typeof raw.entry_date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(raw.entry_date)) return null;
  const pick = (v: any, opts: Option[]) => (opts.some(o => o[0] === v) ? v : null);
  return {
    entry_date: raw.entry_date,
    new_cycle: !!raw.new_cycle,
    bleeding: pick(raw.bleeding, BLEEDING),
    mucus: pick(raw.mucus, MUCUS),
    descriptors: Array.isArray(raw.descriptors) ? raw.descriptors.filter((d: any) => DESC.some(o => o[0] === d)) : [],
    frequency: pick(raw.frequency, FREQ),
    sticker: STICKERS.some(s => s[0] === raw.sticker) ? raw.sticker : null,
    is_peak: !!raw.is_peak,
    intercourse: !!raw.intercourse,
    notes: typeof raw.notes === 'string' && raw.notes.trim() ? raw.notes.trim() : null
  };
}
