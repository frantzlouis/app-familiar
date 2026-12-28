import { useCallback, useEffect, useMemo, useState } from 'react';
import { supabase } from '../lib/supabase';
import { useSession } from '../lib/session';
import type { Person } from '../lib/types';
import Crud, { type Field } from '../components/Crud';
import { deleteLinkedEvent, syncEvent } from '../lib/eventSync';
import { fmtShort, todayStr } from '../lib/creighton';
import { BEFORE, EVERY, UNITS, dosesBetween, durationLabel, everyLabel, isoMs, msDate, msIso, msTime, nextDose, nowLocalMs, type Med } from '../lib/meds';

type Row = { id: string } & Record<string, any>;
type Tab = 'recetas' | 'citas' | 'vacunas' | 'fichas';
const TABS: [Tab, string][] = [['recetas', 'Recetas'], ['citas', 'Citas'], ['vacunas', 'Vacunas'], ['fichas', 'Fichas']];
type Taken = { med_id: string; dose_at: string; taken_by_person: string | null };
const MEDS = ['Paracetamol', 'Ibuprofeno', 'Amoxicilina', 'Loratadina', 'Cetirizina', 'Montelukast', 'Salbutamol', 'Ambroxol', 'Omeprazol', 'Metformina', 'Losartán', 'Vitamina D', 'Ácido fólico', 'Hierro'];
const HOUR = 3600 * 1000;

const SPECIALTIES = ['Pediatra', 'Médico general', 'Dentista', 'Ginecólogo', 'Alergólogo', 'Otorrino', 'Oftalmólogo', 'Dermatólogo', 'Nutriólogo', 'Laboratorio'];
const VACCINES = ['BCG', 'Hepatitis B', 'Hexavalente', 'Rotavirus', 'Neumocócica conjugada', 'Influenza', 'SRP (sarampión, rubéola, parotiditis)', 'Hepatitis A', 'Varicela', 'DPT', 'VPH', 'COVID-19', 'Td (tétanos y difteria)', 'Neumocócica polisacárida'];
const DOSES = ['1ª dosis', '2ª dosis', '3ª dosis', '4ª dosis', 'Refuerzo', 'Única', 'Anual'];
const BLOOD: [string, string][] = ['O+', 'O-', 'A+', 'A-', 'B+', 'B-', 'AB+', 'AB-'].map(b => [b, b]);
const hm = (t: string | null) => (t ? String(t).slice(0, 5) : '');

export default function Salud() {
  const { membership } = useSession();
  const fid = membership!.family_id;
  const canEdit = !!membership?.is_manager;
  const [tab, setTab] = useState<Tab>('recetas');
  const [meds, setMeds] = useState<Med[]>([]);
  const [taken, setTaken] = useState<Map<string, Taken>>(new Map());
  const [myPerson, setMyPerson] = useState<string | null>(null);
  const [now, setNow] = useState(nowLocalMs());
  const [who, setWho] = useState<string>('');
  const [d, setD] = useState<{ people: Person[]; profiles: Row[]; appts: Row[]; vaccines: Row[] }>({ people: [], profiles: [], appts: [], vaccines: [] });
  const [err, setErr] = useState('');

  const load = useCallback(async () => {
    const [p, f, a, v] = await Promise.all([
      supabase.from('people').select('*').order('full_name'),
      supabase.from('health_profiles').select('*'),
      supabase.from('health_appointments').select('*').order('appt_date', { ascending: false }),
      supabase.from('health_vaccines').select('*').order('applied_date', { ascending: false, nullsFirst: true })
    ]);
    const e = [p, f, a, v].find(r => r.error)?.error;
    if (e) { setErr(e.message); return; }
    setErr('');
    setD({ people: p.data as Person[], profiles: f.data as Row[], appts: a.data as Row[], vaccines: v.data as Row[] });
    const { data: { session } } = await supabase.auth.getSession();
    setMyPerson((p.data as Person[]).find(x => x.user_id && x.user_id === session?.user.id)?.id ?? null);
    // Recetas y tomas de los últimos días (si todavía no se corre la migración 0019, se avisa)
    const [m, t] = await Promise.all([
      supabase.from('health_meds').select('*').order('created_at', { ascending: false }),
      supabase.from('health_med_doses').select('med_id, dose_at, taken_by_person').gte('dose_at', msIso(nowLocalMs() - 3 * 24 * HOUR))
    ]);
    if (m.error || t.error) { setErr((m.error || t.error)!.message); return; }
    setMeds(m.data as Med[]);
    setTaken(new Map((t.data as Taken[]).map(x => [`${x.med_id}|${x.dose_at.slice(0, 16)}`, x])));
    setNow(nowLocalMs());
  }, []);
  useEffect(() => { load(); }, [load]);
  useEffect(() => { const i = setInterval(() => setNow(nowLocalMs()), 60000); return () => clearInterval(i); }, []);

  const family = d.people.filter(p => p.circle === 'nuclear');
  const personOpts: [string, string][] = family.map(p => [p.id, p.nickname || p.full_name]);
  const nameOf = (id: string) => personOpts.find(o => o[0] === id)?.[1] ?? '';
  const mine = <T extends Row>(rows: T[]) => (who ? rows.filter(r => r.person_id === who) : rows);
  const today = todayStr();

  // Próximas citas primero (de la más cercana), luego las pasadas (de la más reciente)
  const appts = useMemo(() => {
    const rows = mine(d.appts);
    const next = rows.filter(r => r.appt_date >= today).sort((a, b) => a.appt_date.localeCompare(b.appt_date));
    const past = rows.filter(r => r.appt_date < today);
    return [...next, ...past];
  }, [d.appts, who, today]); // eslint-disable-line react-hooks/exhaustive-deps

  const pendingVaccines = mine(d.vaccines).filter(v => v.next_date && v.next_date >= today).sort((a, b) => a.next_date.localeCompare(b.next_date));

  const personField: Field = { key: 'person_id', label: 'Persona', type: 'select', options: personOpts, required: true };
  const apptFields: Field[] = [
    personField,
    { key: 'appt_date', label: 'Fecha', type: 'date', required: true },
    { key: 'appt_time', label: 'Hora', type: 'time' },
    { key: 'specialty', label: 'Especialidad', type: 'text', list: SPECIALTIES },
    { key: 'doctor', label: 'Doctor(a)', type: 'text' },
    { key: 'place', label: 'Lugar', type: 'text', placeholder: 'Clínica, hospital, consultorio…' },
    { key: 'reason', label: 'Motivo', type: 'text' },
    { key: 'notes', label: 'Indicaciones o resultado', type: 'textarea', help: 'Después de la cita: diagnóstico, medicamento, próxima revisión…' }
  ];
  const vaccineFields: Field[] = [
    personField,
    { key: 'vaccine', label: 'Vacuna', type: 'text', required: true, list: VACCINES },
    { key: 'dose', label: 'Dosis', type: 'text', list: DOSES },
    { key: 'applied_date', label: 'Fecha en que se aplicó', type: 'date', help: 'Déjala vacía si todavía está pendiente.' },
    { key: 'next_date', label: 'Próxima dosis', type: 'date', help: 'Se agrega al Calendario con aviso una semana y un día antes.' },
    { key: 'lot', label: 'Lote', type: 'text' },
    { key: 'place', label: 'Lugar de aplicación', type: 'text' },
    { key: 'notes', label: 'Notas', type: 'textarea' }
  ];
  const profileFields: Field[] = [
    personField,
    { key: 'blood_type', label: 'Tipo de sangre', type: 'select', options: BLOOD },
    { key: 'allergies', label: 'Alergias', type: 'textarea', placeholder: 'Medicamentos, alimentos, polvo, polen…' },
    { key: 'conditions', label: 'Padecimientos', type: 'textarea' },
    { key: 'medications', label: 'Medicamentos actuales', type: 'textarea' },
    { key: 'doctor', label: 'Médico de cabecera', type: 'text' },
    { key: 'doctor_phone', label: 'Teléfono del médico', type: 'text' },
    { key: 'insurance', label: 'Seguro o institución', type: 'text', placeholder: 'IMSS, ISSSTE, seguro de gastos médicos…' },
    { key: 'notes', label: 'Notas', type: 'textarea' }
  ];
  const common = { familyId: fid, canEdit, reload: load };

  // ---------- Recetas ----------
  const medFields: Field[] = [
    personField,
    { key: 'medication', label: 'Medicamento', type: 'text', required: true, list: MEDS },
    { key: 'dose', label: 'Dosis', type: 'text', placeholder: '1 tableta de 500 mg, 5 ml, 2 disparos…' },
    { key: 'every_hours', label: 'Cada cuánto', type: 'select', options: EVERY, required: true, numeric: true },
    { key: 'start_date', label: 'Primera toma: fecha', type: 'date', required: true },
    { key: 'start_time', label: 'Primera toma: hora', type: 'time', required: true, help: 'Las demás tomas se calculan a partir de esta hora.' },
    { key: 'duration_unit', label: 'Duración', type: 'select', options: UNITS, required: true },
    { key: 'duration_value', label: 'Cuántos', type: 'number', required: true, showIf: x => x.duration_unit !== 'continuo', placeholder: '7, 15, 3…' },
    { key: 'notify_before', label: 'Aviso', type: 'select', options: BEFORE, required: true, numeric: true },
    { key: 'prescribed_by', label: 'Recetó', type: 'text', placeholder: 'Doctor(a) o clínica' },
    { key: 'notes', label: 'Indicaciones', type: 'textarea', placeholder: 'Con alimentos, no manejar, suspender si…' },
    { key: 'active', label: 'Activa (desmárcala para suspenderla)', type: 'checkbox' }
  ];
  const ended = (m: Med) => !!m.end_at && isoMs(m.end_at) <= now;
  const myMeds = mine(meds as unknown as Row[]) as unknown as Med[];
  const medRows = [...myMeds].sort((a, b) => Number(ended(a) || !a.active) - Number(ended(b) || !b.active));
  // Tomas de hoy (y las de la madrugada siguiente no; solo el día de hoy)
  const dayStart = Date.UTC(...(today.split('-').map(Number).map((n, i) => (i === 1 ? n - 1 : n)) as [number, number, number]));
  const todayDoses = myMeds.filter(m => m.active)
    .flatMap(m => dosesBetween(m, dayStart, dayStart + 24 * HOUR).map(t => ({ m, t, k: `${m.id}|${msIso(t).slice(0, 16)}` })))
    .sort((a, b) => a.t - b.t);
  async function markTaken(m: Med, t: number) {
    const k = `${m.id}|${msIso(t).slice(0, 16)}`;
    const was = taken.get(k);
    setTaken(x => { const n = new Map(x); was ? n.delete(k) : n.set(k, { med_id: m.id, dose_at: msIso(t), taken_by_person: myPerson }); return n; });
    const { error } = was
      ? await supabase.from('health_med_doses').delete().eq('med_id', m.id).eq('dose_at', msIso(t))
      : await supabase.from('health_med_doses').insert({ med_id: m.id, dose_at: msIso(t), family_id: fid, taken_by_person: myPerson });
    if (error) { setErr(error.message); load(); }
  }
  const medSummary = (m: Med) => {
    const nx = m.active && !ended(m) ? nextDose(m, now) : null;
    return {
      title: `${m.medication} · ${nameOf(m.person_id)}`,
      sub: [m.dose, everyLabel(m.every_hours), durationLabel(m),
        m.end_at ? `hasta ${fmtShort(m.end_at.slice(0, 10))} ${m.end_at.slice(11, 16)}` : null,
        nx ? `próxima: ${msDate(nx) === today ? 'hoy' : fmtShort(msDate(nx))} ${msTime(nx)}` : null].filter(Boolean).join(' · '),
      right: !m.active ? 'Suspendida' : ended(m) ? 'Terminada' : undefined
    };
  };

  return (
    <>
      <h1>Salud</h1>
      <nav className="tabs" aria-label="Secciones">
        {TABS.map(([k, l]) => <button key={k} className={tab === k ? 'active' : ''} onClick={() => setTab(k)}>{l}</button>)}
      </nav>
      {personOpts.length > 0 && (
        <div className="chips" role="group" aria-label="Persona" style={{ marginBottom: 12 }}>
          <button type="button" aria-pressed={!who} className={'chip pill' + (!who ? ' on' : '')} onClick={() => setWho('')}>Todos</button>
          {personOpts.map(([id, n]) => <button type="button" key={id} aria-pressed={who === id} className={'chip pill' + (who === id ? ' on' : '')} onClick={() => setWho(id)}>{n}</button>)}
        </div>
      )}
      {err && <p className="err">{err}</p>}
      {personOpts.length === 0 && <p className="muted">Primero registren a la familia cercana en <b>Familia</b> (Personas).</p>}

      {tab === 'recetas' && (
        <>
          <section className="card">
            <h2>Tomas de hoy</h2>
            {todayDoses.length === 0
              ? <p className="muted small">No hay tomas programadas para hoy.</p>
              : <ul className="plain-list doses">
                  {todayDoses.map(({ m, t, k }) => {
                    const tk = taken.get(k);
                    const late = !tk && t < now - 15 * 60000;
                    return (
                      <li key={k} className={'row between nowrap' + (tk ? ' taken' : '')}>
                        <span><b>{msTime(t)}</b> · {m.medication}{m.dose ? ` (${m.dose})` : ''} — {nameOf(m.person_id)}
                          {tk && <small className="muted"> · tomada{tk.taken_by_person ? ` (marcó ${nameOf(tk.taken_by_person)})` : ''}</small>}
                          {late && <small className="err"> · pendiente</small>}
                        </span>
                        {canEdit && <button type="button" className={tk ? 'ghost small' : 'small'} onClick={() => markTaken(m, t)}>{tk ? 'Deshacer' : 'Tomada'}</button>}
                      </li>
                    );
                  })}
                </ul>}
          </section>
          <Crud {...common} table="health_meds" rows={medRows as unknown as Row[]} fields={medFields} addLabel="+ Receta"
            defaults={{ person_id: who, start_date: today, every_hours: 8, duration_unit: 'dias', duration_value: 7, notify_before: 5, active: true }}
            empty="Registren cada receta: medicamento, cada cuántas horas, desde cuándo y por cuánto tiempo."
            intro={<p className="muted small">Antes de cada toma llega un aviso a la persona (si usa la app) o a toda la familia (por ejemplo, para los niños).</p>}
            summary={r => medSummary(r as unknown as Med)}
            extra={r => r.notes ? <div><small>{r.notes}</small></div> : null} />
        </>
      )}

      {tab === 'citas' && <Crud {...common} table="health_appointments" rows={appts} fields={apptFields} addLabel="+ Cita"
        defaults={{ person_id: who, appt_date: today }} empty="Sin citas registradas."
        intro={<p className="muted small">Cada cita se agrega al Calendario con aviso un día y dos horas antes.</p>}
        onSaved={async r => {
          const title = `Cita: ${r.specialty || 'médica'}${nameOf(r.person_id) ? ` (${nameOf(r.person_id)})` : ''}`;
          await syncEvent('health_appointments', r, fid, {
            title, kind: 'cita', start_date: r.appt_date, all_day: !r.appt_time, start_time: r.appt_time || null,
            location: r.place, person_ids: [r.person_id], notes: r.reason, reminders: r.appt_time ? [1440, 120] : [1440]
          });
        }}
        onDeleted={r => deleteLinkedEvent(r)}
        summary={r => ({
          title: `${r.specialty || 'Cita médica'} · ${nameOf(r.person_id)}`,
          sub: [`${fmtShort(r.appt_date)}${r.appt_time ? ' ' + hm(r.appt_time) : ''}`, r.doctor, r.place, r.reason].filter(Boolean).join(' · '),
          right: r.appt_date >= today ? 'Próxima' : undefined
        })}
        extra={r => r.notes ? <div><small>{r.notes}</small></div> : null} />}

      {tab === 'vacunas' && (
        <>
          {pendingVaccines.length > 0 && (
            <section className="card">
              <h2>Próximas dosis</h2>
              <ul className="plain-list">{pendingVaccines.map(v => <li key={v.id} className="row between nowrap"><span>{v.vaccine}{v.dose ? ` · ${v.dose}` : ''} — {nameOf(v.person_id)}</span><b>{fmtShort(v.next_date)}</b></li>)}</ul>
            </section>
          )}
          <Crud {...common} table="health_vaccines" rows={mine(d.vaccines)} fields={vaccineFields} addLabel="+ Vacuna"
            defaults={{ person_id: who }} empty="Capturen las vacunas de la cartilla de cada uno."
            intro={<p className="muted small">Copien las dosis de la Cartilla Nacional de Salud de cada persona. Si me mandan una foto de la cartilla, les preparo la carga.</p>}
            onSaved={async r => {
              await syncEvent('health_vaccines', r, fid, r.next_date ? {
                title: `Vacuna: ${r.vaccine}${r.dose ? ` (${r.dose})` : ''} — ${nameOf(r.person_id)}`,
                kind: 'cita', start_date: r.next_date, all_day: true, person_ids: [r.person_id], reminders: [10080, 1440]
              } : null);
            }}
            onDeleted={r => deleteLinkedEvent(r)}
            summary={r => ({
              title: `${r.vaccine}${r.dose ? ` · ${r.dose}` : ''}`,
              sub: [nameOf(r.person_id), r.applied_date ? `Aplicada ${fmtShort(r.applied_date)}` : 'Pendiente', r.next_date ? `Próxima ${fmtShort(r.next_date)}` : null].filter(Boolean).join(' · ')
            })} />
        </>
      )}

      {tab === 'fichas' && <Crud {...common} table="health_profiles" rows={mine(d.profiles)} fields={profileFields} addLabel="+ Ficha"
        defaults={{ person_id: who }} empty="Una ficha por persona: tipo de sangre, alergias, médico y seguro. Útil en una urgencia."
        summary={r => ({ title: nameOf(r.person_id), sub: [r.blood_type ? `Sangre ${r.blood_type}` : null, r.allergies ? `Alergias: ${r.allergies}` : null, r.insurance].filter(Boolean).join(' · ') })}
        extra={r => (r.doctor || r.doctor_phone) ? <div><small className="muted">Médico: {[r.doctor, r.doctor_phone].filter(Boolean).join(' · ')}</small></div> : null} />}
    </>
  );
}
