import { useCallback, useEffect, useMemo, useState } from 'react';
import { supabase } from '../lib/supabase';
import { useSession } from '../lib/session';
import type { Person } from '../lib/types';
import Crud, { type Field } from '../components/Crud';
import { deleteLinkedEvent, syncEvent } from '../lib/eventSync';
import { fmtShort, todayStr } from '../lib/creighton';

type Row = { id: string } & Record<string, any>;
type Tab = 'citas' | 'vacunas' | 'fichas';
const TABS: [Tab, string][] = [['citas', 'Citas'], ['vacunas', 'Vacunas'], ['fichas', 'Fichas']];

const SPECIALTIES = ['Pediatra', 'Médico general', 'Dentista', 'Ginecólogo', 'Alergólogo', 'Otorrino', 'Oftalmólogo', 'Dermatólogo', 'Nutriólogo', 'Laboratorio'];
const VACCINES = ['BCG', 'Hepatitis B', 'Hexavalente', 'Rotavirus', 'Neumocócica conjugada', 'Influenza', 'SRP (sarampión, rubéola, parotiditis)', 'Hepatitis A', 'Varicela', 'DPT', 'VPH', 'COVID-19', 'Td (tétanos y difteria)', 'Neumocócica polisacárida'];
const DOSES = ['1ª dosis', '2ª dosis', '3ª dosis', '4ª dosis', 'Refuerzo', 'Única', 'Anual'];
const BLOOD: [string, string][] = ['O+', 'O-', 'A+', 'A-', 'B+', 'B-', 'AB+', 'AB-'].map(b => [b, b]);
const hm = (t: string | null) => (t ? String(t).slice(0, 5) : '');

export default function Salud() {
  const { membership } = useSession();
  const fid = membership!.family_id;
  const canEdit = !!membership?.is_manager;
  const [tab, setTab] = useState<Tab>('citas');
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
  }, []);
  useEffect(() => { load(); }, [load]);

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
