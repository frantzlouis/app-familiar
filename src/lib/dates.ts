// Fechas "solo día" (YYYY-MM-DD) siempre en hora local, nunca en UTC.

export function todayLocal(): Date {
  const n = new Date();
  return new Date(n.getFullYear(), n.getMonth(), n.getDate());
}

export function nextBirthday(birth: string) {
  const [y, m, d] = birth.split('-').map(Number);
  const t = todayLocal();
  let next = new Date(t.getFullYear(), m - 1, d);
  if (next < t) next = new Date(t.getFullYear() + 1, m - 1, d);
  const days = Math.round((next.getTime() - t.getTime()) / 864e5);
  return { days, turns: next.getFullYear() - y, date: next };
}

export function formatDay(date: Date): string {
  return date.toLocaleDateString('es-MX', { day: 'numeric', month: 'long' });
}

export function birthdayLabel(birth: string): string {
  const { days, turns, date } = nextBirthday(birth);
  if (days === 0) return `¡Hoy cumple ${turns}!`;
  if (days === 1) return `Mañana cumple ${turns}`;
  return `Cumple ${turns} el ${formatDay(date)} (en ${days} días)`;
}
