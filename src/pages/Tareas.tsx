import { useCallback, useEffect, useMemo, useState } from 'react';
import { supabase } from '../lib/supabase';
import { useSession } from '../lib/session';
import type { Person } from '../lib/types';
import Crud, { type Field } from '../components/Crud';
import { addDays, todayStr } from '../lib/creighton';
import { dayLong, period } from '../lib/report';
import { REPEATS, dueOn, repeatLabel, weekOf, type Chore } from '../lib/chores';

type Tab = 'hoy' | 'semana' | 'todas';
const TABS: [Tab, string][] = [['hoy', 'Hoy'], ['semana', 'Semana'], ['todas', 'Todas']];
type Done = { chore_id: string; occ_date: string; done_by: string | null; done_by_person: string | null };
const key = (id: string, d: string) => `${id}|${d}`;

export default function Tareas() {
  const { membership } = useSession();
  const fid = membership!.family_id;
  const canEdit = !!membership?.is_manager;
  const [tab, setTab] = useState<Tab>('hoy');
  const [chores, setChores] = useState<Chore[]>([]);
  const [done, setDone] = useState<Map<string, Done>>(new Map());
  const [people, setPeople] = useState<Person[]>([]);
  const [day, setDay] = useState(todayStr());
  const [who, setWho] = useState('');
  const [myPerson, setMyPerson] = useState<string | null>(null);
  const [err, setErr] = useState('');

  const load = useCallback(async () => {
    const [c, d, p] = await Promise.all([
      supabase.from('chores').select('*').order('title'),
      supabase.from('chore_done').select('chore_id, occ_date, done_by, done_by_person').gte('occ_date', addDays(todayStr(), -45)),
      supabase.from('people').select('*').order('full_name')
    ]);
    const e = [c, d, p].find(x => x.error)?.error;
    if (e) { setErr(e.message); return; }
    setErr('');
    setChores(c.data as Chore[]);
    setDone(new Map((d.data as Done[]).map(x => [key(x.chore_id, x.occ_date), x])));
    setPeople(p.data as Person[]);
    const { data: { session } } = await supabase.auth.getSession();
    setMyPerson((p.data as Person[]).find(x => x.user_id && x.user_id === session?.user.id)?.id ?? null);
  }, []);
  useEffect(() => { load(); }, [load]);

  const family = people.filter(p => p.circle === 'nuclear');
  const personOpts: [string, string][] = family.map(p => [p.id, p.nickname || p.full_name]);
  const namesOf = (ids?: string[] | null) => (ids?.length ? ids.map(id => personOpts.find(o => o[0] === id)?.[1]).filter(Boolean).join(', ') : 'Cualquiera');

  const dayList = useMemo(() => chores.filter(c => dueOn(c, day) && (!who || (c.person_ids ?? []).includes(who)))
    .sort((a, b) => Number(done.has(key(a.id, day))) - Number(done.has(key(b.id, day))) || (a.due_time ?? '99').localeCompare(b.due_time ?? '99')), [chores, day, who, done]);
  const doneCount = dayList.filter(c => done.has(key(c.id, day))).length;

  async function toggle(c: Chore) {
    if (!canEdit) return;
    const k = key(c.id, day);
    const was = done.get(k);
    // Cambio inmediato en pantalla; si falla, se revierte
    // Al marcarla, queda hecha por quien la marca (si su usuario está ligado a una persona); se puede cambiar abajo
    const by = myPerson;
    setDone(m => { const n = new Map(m); was ? n.delete(k) : n.set(k, { chore_id: c.id, occ_date: day, done_by: membership!.email, done_by_person: by }); return n; });
    const { error } = was
      ? await supabase.from('chore_done').delete().eq('chore_id', c.id).eq('occ_date', day)
      : await supabase.from('chore_done').insert({ chore_id: c.id, occ_date: day, family_id: fid, done_by_person: by });
    if (error) { setErr(error.message); load(); }
  }

  async function setDoneBy(c: Chore, person: string) {
    const k = key(c.id, day);
    setDone(m => { const n = new Map(m); const d = n.get(k); if (d) n.set(k, { ...d, done_by_person: person || null }); return n; });
    const { error } = await supabase.from('chore_done').update({ done_by_person: person || null }).eq('chore_id', c.id).eq('occ_date', day);
    if (error) { setErr(error.message); load(); }
  }

  const week = weekOf(day);
  const weekStats = family.map(p => {
    let total = 0, ok = 0, did = 0, forOthers = 0;
    for (const d of week) for (const c of chores) {
      if (!dueOn(c, d)) continue;
      const mine = (c.person_ids ?? []).includes(p.id);
      const dn = done.get(key(c.id, d));
      if (mine) { total++; if (dn) ok++; }
      if (dn?.done_by_person === p.id) { did++; if (!mine) forOthers++; }
    }
    return { id: p.id, name: p.nickname || p.full_name, total, ok, did, forOthers };
  }).filter(s => s.total > 0 || s.did > 0);

  const fields: Field[] = [
    { key: 'title', label: 'Tarea', type: 'text', required: true, list: ['Lavar los trastes', 'Sacar la basura', 'Barrer', 'Trapear', 'Tender la cama', 'Recoger juguetes', 'Lavar ropa', 'Doblar ropa', 'Regar plantas', 'Darle de comer a la mascota', 'Hacer la tarea', 'Limpiar el baño', 'Ir al súper'] },
    { key: 'person_ids', label: 'Le toca a (puedes elegir varias personas)', type: 'multi', options: personOpts, help: 'Sin nadie marcado, le toca a cualquiera.' },
    { key: 'repeat', label: 'Se repite', type: 'select', options: REPEATS, required: true },
    { key: 'weekdays', label: 'Qué días', type: 'weekdays', showIf: d => d.repeat === 'weekly' },
    { key: 'start_date', label: 'Desde', type: 'date', required: true, help: 'Para "Una sola vez" o "Cada mes", esta fecha marca el día.' },
    { key: 'due_time', label: 'Hora (opcional)', type: 'time' },
    { key: 'notes', label: 'Notas', type: 'textarea' },
    { key: 'active', label: 'Activa', type: 'checkbox' }
  ];

  return (
    <>
      <h1>Tareas de la casa</h1>
      <nav className="tabs" aria-label="Secciones">
        {TABS.map(([k, l]) => <button key={k} className={tab === k ? 'active' : ''} onClick={() => setTab(k)}>{l}</button>)}
      </nav>
      {err && <p className="err">{err}</p>}

      {tab === 'hoy' && (
        <>
          <div className="row between nowrap">
            <button className="ghost" aria-label="Día anterior" onClick={() => setDay(addDays(day, -1))}>‹</button>
            <h2 className="cap-inline" style={{ margin: 0, textAlign: 'center' }}>{day === todayStr() ? 'Hoy' : dayLong(day)}</h2>
            <button className="ghost" aria-label="Día siguiente" onClick={() => setDay(addDays(day, 1))}>›</button>
          </div>
          {personOpts.length > 0 && (
            <div className="chips" role="group" aria-label="Persona" style={{ margin: '10px 0' }}>
              <button type="button" aria-pressed={!who} className={'chip pill' + (!who ? ' on' : '')} onClick={() => setWho('')}>Todos</button>
              {personOpts.map(([id, n]) => <button type="button" key={id} aria-pressed={who === id} className={'chip pill' + (who === id ? ' on' : '')} onClick={() => setWho(id)}>{n}</button>)}
            </div>
          )}
          {dayList.length > 0 && (
            <>
              <p className="muted small" role="status">{doneCount} de {dayList.length} hechas</p>
              <div className="bar" style={{ marginBottom: 12 }}><i style={{ width: `${(doneCount / dayList.length) * 100}%` }} /></div>
            </>
          )}
          {dayList.length === 0
            ? <p className="muted">{chores.length ? 'No hay tareas para este día.' : 'Todavía no hay tareas. Créenlas en la pestaña "Todas".'}</p>
            : (
              <ul className="chores">
                {dayList.map(c => {
                  const d = done.get(key(c.id, day));
                  return (
                    <li key={c.id} className={d ? 'done' : ''}>
                      <label className="chore">
                        <input type="checkbox" checked={!!d} disabled={!canEdit} onChange={() => toggle(c)} />
                        <span className="ct">
                          <b>{c.title}</b>
                          <small className="muted">{[namesOf(c.person_ids), c.due_time ? c.due_time.slice(0, 5) : null, c.notes].filter(Boolean).join(' · ')}</small>
                        </span>
                      </label>
                      {d && (
                        <label className="done-by small">
                          Hecha por
                          <select value={d.done_by_person ?? ''} disabled={!canEdit} onChange={e => setDoneBy(c, e.target.value)}>
                            <option value="">¿Quién la hizo?</option>
                            {personOpts.map(([id, n]) => <option key={id} value={id}>{n}</option>)}
                          </select>
                        </label>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
        </>
      )}

      {tab === 'semana' && (
        <>
          <div className="row between nowrap">
            <button className="ghost" aria-label="Semana anterior" onClick={() => setDay(addDays(day, -7))}>‹</button>
            <h2 style={{ margin: 0, textAlign: 'center' }}>{period('semana', day).label}</h2>
            <button className="ghost" aria-label="Semana siguiente" onClick={() => setDay(addDays(day, 7))}>›</button>
          </div>
          {weekStats.length === 0 ? <p className="muted">Sin tareas asignadas esta semana.</p> : (
            <section className="card">
              <ul className="hbars">
                {weekStats.map(s => (
                  <li key={s.id}>
                    <div className="row between nowrap"><span>{s.name}</span><b>{s.total ? `${s.ok} de ${s.total}` : 'Sin asignadas'}</b></div>
                    {s.total > 0 && <div className="hb-track"><i className="s1" style={{ width: `${(s.ok / s.total) * 100}%` }} /></div>}
                    <small className="muted">Hizo {s.did} {s.did === 1 ? 'tarea' : 'tareas'}{s.forOthers ? ` · ${s.forOthers} de otras personas` : ''}</small>
                  </li>
                ))}
              </ul>
            </section>
          )}
          {week.map(d => {
            const list = chores.filter(c => dueOn(c, d));
            if (!list.length) return null;
            const ok = list.filter(c => done.has(key(c.id, d))).length;
            return (
              <button key={d} type="button" className="week-day" onClick={() => { setDay(d); setTab('hoy'); }}>
                <span className="cap-inline">{dayLong(d)}</span><b>{ok}/{list.length}</b>
              </button>
            );
          })}
        </>
      )}

      {tab === 'todas' && (
        <Crud table="chores" familyId={fid} canEdit={canEdit} reload={load} rows={chores as any} fields={fields} addLabel="+ Tarea"
          defaults={{ repeat: 'daily', start_date: todayStr(), active: true, weekdays: [] }}
          empty="Agreguen las tareas de la casa y a quién le tocan."
          summary={r => ({ title: r.title, sub: [namesOf(r.person_ids), repeatLabel(r as Chore), r.due_time ? String(r.due_time).slice(0, 5) : null, r.active ? null : 'Pausada'].filter(Boolean).join(' · ') })} />
      )}
    </>
  );
}
