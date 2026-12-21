// Utilidades de dinero (MXN) y simulación del plan de pagos.

export const mxn = (n: number | null | undefined) =>
  n == null || Number.isNaN(Number(n)) ? '—'
    : Number(n).toLocaleString('es-MX', { style: 'currency', currency: 'MXN', maximumFractionDigits: 0 });

export const num = (v: unknown) => (v == null || v === '' ? 0 : Number(v));

// Cuántas veces al mes llega un ingreso
export const FREQ_FACTOR: Record<string, number> = { mensual: 1, quincenal: 2, catorcenal: 26 / 12, semanal: 52 / 12, unico: 0 };

export function monthsUntil(date: string): number {
  const t = new Date();
  const [y, m] = date.split('-').map(Number);
  return Math.max(1, (y - t.getFullYear()) * 12 + (m - 1 - t.getMonth()));
}

export function monthLabel(monthsFromNow: number): string {
  const d = new Date();
  d.setDate(1);
  d.setMonth(d.getMonth() + monthsFromNow);
  return d.toLocaleDateString('es-MX', { month: 'long', year: 'numeric' });
}

export type DebtIn = { id: string; name: string; balance: number; annual_rate: number | null; payment: number | null };
export type Strategy = 'avalancha' | 'bola';
export type PlanResult = {
  months: number;
  totalInterest: number;
  stuck: boolean;                         // con estos pagos no se termina de pagar
  rows: { id: string; name: string; month: number | null; interest: number }[];
  underwater: string[];                   // deudas cuyo pago no cubre ni los intereses
};

// Simula mes a mes: se cubren todos los pagos fijos; el dinero extra (y lo que se libera
// al terminar una deuda) se va a la deuda prioritaria según la estrategia.
export function simulate(debts: DebtIn[], strategy: Strategy, extra: number): PlanResult {
  const ds = debts.filter(d => num(d.balance) > 0).map(d => ({
    id: d.id, name: d.name, bal: num(d.balance), r: num(d.annual_rate) / 100 / 12, pay: num(d.payment), interest: 0, month: null as number | null
  }));
  const underwater = ds.filter(d => d.pay <= d.bal * d.r).map(d => d.name);
  const order = [...ds].sort(strategy === 'avalancha' ? (a, b) => b.r - a.r || a.bal - b.bal : (a, b) => a.bal - b.bal || b.r - a.r);
  const budget = ds.reduce((s, d) => s + d.pay, 0) + Math.max(0, extra);
  let month = 0, totalInterest = 0;
  while (ds.some(d => d.bal > 0.5) && month < 600) {
    month++;
    for (const d of ds) if (d.bal > 0) { const i = d.bal * d.r; d.bal += i; d.interest += i; totalInterest += i; }
    let avail = budget;
    for (const d of ds) if (d.bal > 0) { const p = Math.min(d.pay, d.bal, avail); d.bal -= p; avail -= p; }
    for (const d of order) if (d.bal > 0 && avail > 0) { const p = Math.min(avail, d.bal); d.bal -= p; avail -= p; }
    for (const d of ds) if (d.bal <= 0.5 && d.month == null) { d.month = month; d.bal = 0; }
  }
  return {
    months: month,
    totalInterest,
    stuck: month >= 600,
    rows: order.map(d => ({ id: d.id, name: d.name, month: d.month, interest: d.interest }))
      .sort((a, b) => (a.month ?? 9999) - (b.month ?? 9999)),
    underwater
  };
}
