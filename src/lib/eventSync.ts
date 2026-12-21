import { supabase } from './supabase';

export type EventSpec = {
  title: string;
  kind: string;
  start_date: string;
  all_day: boolean;
  start_time?: string | null;
  location?: string | null;
  notes?: string | null;
  person_ids?: string[];
  reminders: number[];
  repeat?: string;
};

// Mantiene un evento del Calendario ligado a un registro (cita, vacuna, deuda…).
// `spec` null = el registro ya no necesita evento: se borra.
export async function syncEvent(table: string, row: { id: string; event_id?: string | null }, familyId: string, spec: EventSpec | null) {
  if (!spec) {
    if (row.event_id) {
      await supabase.from('events').delete().eq('id', row.event_id);
      await supabase.from(table).update({ event_id: null }).eq('id', row.id);
    }
    return;
  }
  const ev = { family_id: familyId, repeat: 'none', person_ids: [], location: null, notes: null, start_time: null, ...spec };
  if (row.event_id) {
    const { data } = await supabase.from('events').update(ev).eq('id', row.event_id).select('id');
    if (data && data.length) return;
  }
  const { data, error } = await supabase.from('events').insert(ev).select('id').single();
  if (error) throw error;
  await supabase.from(table).update({ event_id: (data as { id: string }).id }).eq('id', row.id);
}

export async function deleteLinkedEvent(row: { event_id?: string | null } & Record<string, any>) {
  if (row.event_id) await supabase.from('events').delete().eq('id', row.event_id);
}
