import { addDays, todayStr } from './creighton';
import { MONTHS, daysInMonth, ymd } from './calendar';

export type Tx = {
  id: string;
  tx_date: string;
  kind: 'gasto' | 'ahorro' | 'ingreso';
  amount: number;
  category: string | null;
  place: string | null;
  account_id: string | null;
  goal_id: string | null;
  person_id: string | null;
  notes: string | null;
  updated_by?: string | null;
};

export type PeriodKind = 'dia' | 'semana' | 'mes';
export type Period = { kind: PeriodKind; from: string; to: string; label: string };

const parts = (s: string) => s.split('-').map(Number) as [number, number, number];
const weekday = (s: string) => { const [y, m, d] = parts(s); return (new Date(y, m - 1, d).getDay() + 6) % 7; }; // 0 = lunes
const DAYS_SHORT = ['lun', 'mar', 'mié', 'jue', 'vie', 'sáb', 'dom'];

export const dayShort = (s: string) => `${DAYS_SHORT[weekday(s)]} ${parts(s)[2]}`;
export const dayLong = (s: string) => {
  const [y, m, d] = parts(s);
  return new Date(y, m - 1, d).toLocaleDateString('es-MX', { weekday: 'long', day: 'numeric', month: 'long' });
};

export function period(kind: PeriodKind, anchor: string): Period {
  const [y, m, d] = parts(anchor);
  if (kind === 'dia') return { kind, from: anchor, to: anchor, label: dayLong(anchor) };
  if (kind === 'semana') {
    const from = addDays(anchor, -weekday(anchor));
    const to = addDays(from, 6);
    const [, fm, fd] = parts(from); const [, tm, td] = parts(to);
    return { kind, from, to, label: fm === tm ? `${fd} al ${td} de ${MONTHS[tm - 1]}` : `${fd} de ${MONTHS[fm - 1]} al ${td} de ${MONTHS[tm - 1]}` };
  }
  void d;
  return { kind, from: ymd(y, m, 1), to: ymd(y, m, daysInMonth(y, m)), label: `${MONTHS[m - 1]} ${y}` };
}

export function shift(kind: PeriodKind, anchor: string, dir: 1 | -1): string {
  if (kind === 'dia') return addDays(anchor, dir);
  if (kind === 'semana') return addDays(anchor, 7 * dir);
  let [y, m] = parts(anchor);
  m += dir; if (m < 1) { m = 12; y--; } if (m > 12) { m = 1; y++; }
  return ymd(y, m, 1);
}

export const inRange = (t: Tx, from: string, to: string) => t.tx_date >= from && t.tx_date <= to;
export const total = (txs: Tx[], kind: Tx['kind']) => txs.filter(t => t.kind === kind).reduce((s, t) => s + Number(t.amount), 0);

export function sumBy(txs: Tx[], key: (t: Tx) => string): { key: string; value: number }[] {
  const m = new Map<string, number>();
  for (const t of txs) m.set(key(t), (m.get(key(t)) ?? 0) + Number(t.amount));
  return [...m].map(([k, value]) => ({ key: k, value })).sort((a, b) => b.value - a.value);
}

export function days(from: string, to: string): string[] {
  const out: string[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) out.push(d);
  return out;
}

// Los 6 meses que terminan en el mes de `anchor`
export function lastMonths(anchor: string, n = 6): { key: string; label: string; from: string; to: string }[] {
  let [y, m] = parts(anchor);
  const out = [];
  for (let i = 0; i < n; i++) {
    out.unshift({ key: `${y}-${m}`, label: MONTHS[m - 1].slice(0, 3), from: ymd(y, m, 1), to: ymd(y, m, daysInMonth(y, m)) });
    m--; if (m < 1) { m = 12; y--; }
  }
  return out;
}

export const thisMonthStart = () => { const [y, m] = parts(todayStr()); return ymd(y, m, 1); };
