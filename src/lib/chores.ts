import { addDays, diffDays } from './creighton';
import { daysInMonth } from './calendar';

export type Chore = {
  id: string;
  title: string;
  person_id: string | null;
  person_ids: string[];   // responsables (puede ser más de una persona)
  repeat: 'none' | 'daily' | 'weekdays' | 'weekly' | 'monthly';
  weekdays: number[];
  start_date: string;
  due_time: string | null;
  notes: string | null;
  active: boolean;
  source: string | null;
};

export const REPEATS: [Chore['repeat'], string][] = [
  ['daily', 'Todos los días'], ['weekdays', 'De lunes a viernes'], ['weekly', 'Ciertos días de la semana'], ['monthly', 'Cada mes'], ['none', 'Una sola vez']
];
export const WEEKDAY_NAMES = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];

const parts = (s: string) => s.split('-').map(Number);
export const weekdayOf = (s: string) => { const [y, m, d] = parts(s); return (new Date(y, m - 1, d).getDay() + 6) % 7; };

// ¿Le toca a esta tarea en esta fecha?
export function dueOn(c: Chore, date: string): boolean {
  if (!c.active || date < c.start_date) return false;
  switch (c.repeat) {
    case 'none': return date === c.start_date;
    case 'daily': return true;
    case 'weekdays': return weekdayOf(date) < 5;
    case 'weekly': {
      const days = c.weekdays.length ? c.weekdays : [weekdayOf(c.start_date)];
      return days.includes(weekdayOf(date));
    }
    case 'monthly': {
      const [y, m, d] = parts(date);
      const want = Math.min(parts(c.start_date)[2], daysInMonth(y, m));
      return d === want;
    }
  }
}

export function repeatLabel(c: Chore): string {
  if (c.repeat === 'weekly') return (c.weekdays.length ? c.weekdays : [weekdayOf(c.start_date)]).sort().map(i => WEEKDAY_NAMES[i]).join(', ');
  if (c.repeat === 'none') return `Solo el ${c.start_date.split('-').reverse().join('/')}`;
  if (c.repeat === 'monthly') return `Cada mes, día ${Number(c.start_date.slice(8))}`;
  return REPEATS.find(r => r[0] === c.repeat)![1];
}

export const weekOf = (date: string) => { const from = addDays(date, -weekdayOf(date)); return Array.from({ length: 7 }, (_, i) => addDays(from, i)); };
export { diffDays };
