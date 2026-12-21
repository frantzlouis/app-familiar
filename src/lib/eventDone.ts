import { supabase } from './supabase';

export type DoneRow = { event_id: string; occ_date: string; debt_id: string | null; amount_applied: number | null; done_by: string | null };
export type LinkedDebt = { id: string; name: string; balance: number; payment: number | null; event_id: string | null };

export const doneKey = (eventId: string, date: string) => `${eventId}|${date}`;

export async function loadDone(): Promise<Map<string, DoneRow>> {
  const { data } = await supabase.from('event_done').select('event_id, occ_date, debt_id, amount_applied, done_by');
  return new Map(((data ?? []) as DoneRow[]).map(r => [doneKey(r.event_id, r.occ_date), r]));
}

export async function loadLinkedDebts(): Promise<Map<string, LinkedDebt>> {
  const { data } = await supabase.from('fin_debts').select('id, name, balance, payment, event_id').not('event_id', 'is', null);
  return new Map(((data ?? []) as LinkedDebt[]).map(d => [d.event_id!, d]));
}

// Marca una fecha como pagada/hecha; si se indica, resta el pago del saldo de la deuda ligada
export async function markDone(familyId: string, eventId: string, date: string, debt?: LinkedDebt | null) {
  const amount = debt && debt.payment ? Math.min(Number(debt.payment), Number(debt.balance)) : null;
  const { error } = await supabase.from('event_done').insert({
    event_id: eventId, occ_date: date, family_id: familyId, debt_id: amount ? debt!.id : null, amount_applied: amount
  });
  if (error) throw error;
  if (debt && amount) {
    const { error: e2 } = await supabase.from('fin_debts').update({ balance: Math.max(0, Number(debt.balance) - amount) }).eq('id', debt.id);
    if (e2) throw e2;
  }
}

// Deshace la marca y regresa al saldo lo que se había restado
export async function undoDone(row: DoneRow) {
  if (row.debt_id && row.amount_applied) {
    const { data } = await supabase.from('fin_debts').select('balance').eq('id', row.debt_id).maybeSingle();
    if (data) await supabase.from('fin_debts').update({ balance: Number((data as { balance: number }).balance) + Number(row.amount_applied) }).eq('id', row.debt_id);
  }
  const { error } = await supabase.from('event_done').delete().eq('event_id', row.event_id).eq('occ_date', row.occ_date);
  if (error) throw error;
}
