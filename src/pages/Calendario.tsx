import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { useSession } from '../lib/session';
import type { Person } from '../lib/types';
import DoneButton from '../components/DoneButton';
import { doneKey, loadDone, loadLinkedDebts, type DoneRow, type LinkedDebt } from '../lib/eventDone';
import { addDays, fmtLong, todayStr } from '../lib/creighton';
import {
  KINDS, MONTHS, REMINDERS, REPEATS, WEEKDAYS, daysInMonth, hm, kindInfo, occurrences, ymd,
  type EventRow, type Occurrence, type Repeat
} from '../lib/calendar';

type Draft = Omit<EventRow, 'id' | 'family_id'> & { id?: string };

const blank = (date: string): Draft => ({
  title: '', kind: 'compromiso', start_date: date, all_day: true, start_time: null, end_time: null,
  leave_time: null, location: null, notes: null, person_ids: [], repeat: 'none', reminders: [1440]
});

export default function Calendario() {
  const { membership } = useSession();
  const canEdit = !!membership?.is_manager;
  const today = todayStr();
  const [events, setEvents] = useState<EventRow[]>([]);
  const [people, setPeople] = useState<Person[]>([]);
  const [ym, setYm] = useState(() => { const [y, m] = today.split('-').map(Number); return { y, m }; });
  const [selected, setSelected] = useState(today);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [msg, setMsg] = useState<{ text: string; err?: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmDel, setConfirmDel] = useState(false);
  const [done, setDone] = useState<Map<string, DoneRow>>(new Map());
  const [debts, setDebts] = useState<Map<string, LinkedDebt>>(new Map());

  const load = useCallback(async () => {
    const [e, p, dn, db] = await Promise.all([
      supabase.from('events').select('*').order('start_date'),
      supabase.from('people').select('*').order('full_name'),
      loadDone(),
      loadLinkedDebts()
    ]);
    setDone(dn); setDebts(db);
    if (e.error || p.error) { setMsg({ text: (e.error || p.error)!.message, err: true }); return; }
    setEvents(e.data as EventRow[]);
    setPeople(p.data as Person[]);
  }, []);
  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    const onVis = () => { if (!document.hidden) load(); };
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, [load]);

  const first = ymd(ym.y, ym.m, 1);
  const last = ymd(ym.y, ym.m, daysInMonth(ym.y, ym.m));
  const monthOcc = useMemo(() => {
    const map: Record<string, Occurrence[]> = {};
    for (const o of occurrences(events, people, first, last)) (map[o.date] ||= []).push(o);
    return map;
  }, [events, people, first, last]);
  const dayOcc = useMemo(() => occurrences(events, people, selected, selected), [events, people, selected]);
  const upcoming = useMemo(() => occurrences(events, people, today, addDays(today, 30)), [events, people, today]);

  const lead = (new Date(ym.y, ym.m - 1, 1).getDay() + 6) % 7;   // semana empieza en lunes
  const cells: (string | null)[] = [...Array(lead).fill(null), ...Array.from({ length: daysInMonth(ym.y, ym.m) }, (_, i) => ymd(ym.y, ym.m, i + 1))];
  const moveMonth = (delta: number) => setYm(({ y, m }) => { const n = m + delta; return n < 1 ? { y: y - 1, m: 12 } : n > 12 ? { y: y + 1, m: 1 } : { y, m: n }; });
  const goToday = () => { const [y, m] = today.split('-').map(Number); setYm({ y, m }); setSelected(today); };

  const peopleName = (ids: string[]) => ids.map(id => people.find(p => p.id === id)).filter(Boolean).map(p => p!.nickname || p!.full_name).join(', ');
  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setDraft(d => ({ ...d!, [k]: v }));

  function edit(o: Occurrence) {
    if (!o.event || !canEdit) return;
    const { family_id, ...rest } = o.event;
    setDraft({ ...rest, start_time: hm(rest.start_time), end_time: hm(rest.end_time), leave_time: hm(rest.leave_time) });
    setConfirmDel(false); setMsg(null); window.scrollTo(0, 0);
  }

  async function save(e: FormEvent) {
    e.preventDefault();
    if (!draft || !membership) return;
    setBusy(true); setMsg(null);
    const row = {
      family_id: membership.family_id,
      title: draft.title.trim(),
      kind: draft.kind,
      start_date: draft.start_date,
      all_day: draft.all_day,
      start_time: draft.all_day ? null : draft.start_time || null,
      end_time: draft.all_day ? null : draft.end_time || null,
      leave_time: draft.leave_time || null,
      location: draft.location?.trim() || null,
      notes: draft.notes?.trim() || null,
      person_ids: draft.person_ids,
      repeat: draft.repeat,
      reminders: draft.reminders
    };
    const { error } = draft.id
      ? await supabase.from('events').update(row).eq('id', draft.id)
      : await supabase.from('events').insert(row);
    setBusy(false);
    if (error) { setMsg({ text: error.message, err: true }); return; }
    setSelected(row.start_date);
    const [y, m] = row.start_date.split('-').map(Number); setYm({ y, m });
    setDraft(null); setMsg({ text: 'Guardado ✓' }); load();
  }

  async function remove() {
    if (!draft?.id) return;
    if (!confirmDel) { setConfirmDel(true); return; }
    const { error } = await supabase.from('events').delete().eq('id', draft.id);
    if (error) { setMsg({ text: error.message, err: true }); return; }
    setDraft(null); setConfirmDel(false); setMsg({ text: 'Evento borrado' }); load();
  }

  const Item = ({ o, showDate }: { o: Occurrence; showDate?: boolean }) => {
    const e = o.event;
    const details = [
      e && !e.all_day ? [hm(e.start_time), hm(e.end_time)].filter(Boolean).join('–') : 'Todo el día',
      e?.leave_time ? `Salir ${hm(e.leave_time)}` : null,
      e?.location,
      e?.person_ids?.length ? peopleName(e.person_ids) : null,
      e && e.repeat !== 'none' ? REPEATS.find(r => r[0] === e.repeat)![1] : null
    ].filter(Boolean).join(' · ');
    const body = (
      <>
        <span className="dot" style={{ background: o.color }} />
        <span className="ev-text">
          {showDate && <small className="muted cap">{fmtLong(o.date)}</small>}
          <b>{o.title}</b>
          <small className="muted">{o.kind === 'cumple' ? 'Cumpleaños' : details}</small>
        </span>
      </>
    );
    const d = e ? done.get(doneKey(e.id, o.date)) : undefined;
    return (
      <li className={'ev' + (d ? ' ev-done' : '')}>
        {e && canEdit
          ? <button type="button" className="ev-btn" onClick={() => edit(o)}>{body}</button>
          : o.person
            ? <Link to="/familia" className="ev-btn">{body}</Link>
            : <div className="ev-btn">{body}</div>}
        {e && canEdit && <div className="ev-act"><DoneButton occ={o} familyId={membership!.family_id} done={d} debt={debts.get(e.id)} onChange={load} /></div>}
      </li>
    );
  };

  return (
    <>
      <div className="row between">
        <h1>Calendario</h1>
        {canEdit && !draft && <button onClick={() => { setDraft(blank(selected)); setConfirmDel(false); setMsg(null); }}>+ Evento</button>}
      </div>
      {msg && <p className={msg.err ? 'err' : 'muted'}>{msg.text}</p>}

      {draft && (
        <form className="card stack" onSubmit={save}>
          <h2>{draft.id ? 'Editar evento' : 'Nuevo evento'}</h2>
          <label>Qué es<input required value={draft.title} onChange={e => set('title', e.target.value)} placeholder="Boda de Ana y Luis, Pediatra, Pago de tarjeta…" /></label>
          <div className="chips" role="group" aria-label="Tipo">
            {KINDS.map(([v, l, c]) => (
              <button type="button" key={v} aria-pressed={draft.kind === v} className={'chip pill' + (draft.kind === v ? ' on' : '')} onClick={() => set('kind', v)}>
                <span className="dot" style={{ background: c }} />{l}
              </button>
            ))}
          </div>
          <label>Fecha<input type="date" required value={draft.start_date} onChange={e => set('start_date', e.target.value)} /></label>
          <label className="check"><input type="checkbox" checked={draft.all_day} onChange={e => set('all_day', e.target.checked)} /> Todo el día</label>
          {!draft.all_day && (
            <div className="row">
              <label style={{ flex: 1 }}>Empieza<input type="time" value={draft.start_time || ''} onChange={e => set('start_time', e.target.value)} /></label>
              <label style={{ flex: 1 }}>Termina<input type="time" value={draft.end_time || ''} onChange={e => set('end_time', e.target.value)} /></label>
            </div>
          )}
          <label>Hora de salir de casa (opcional)<input type="time" value={draft.leave_time || ''} onChange={e => set('leave_time', e.target.value)} /></label>
          <label>Lugar<input value={draft.location || ''} onChange={e => set('location', e.target.value)} /></label>
          {people.length > 0 && (
            <fieldset className="seg"><legend>Quiénes</legend>
              <div className="chips">
                {people.map(p => {
                  const on = draft.person_ids.includes(p.id);
                  return <button type="button" key={p.id} aria-pressed={on} className={'chip pill' + (on ? ' on' : '')}
                    onClick={() => set('person_ids', on ? draft.person_ids.filter(x => x !== p.id) : [...draft.person_ids, p.id])}>{p.nickname || p.full_name}</button>;
                })}
              </div>
            </fieldset>
          )}
          <label>Repetir
            <select value={draft.repeat} onChange={e => set('repeat', e.target.value as Repeat)}>
              {REPEATS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
          </label>
          <fieldset className="seg"><legend>Avisarme (se activan en la Fase 2b)</legend>
            <div className="chips">
              {REMINDERS.map(([v, l]) => {
                const on = draft.reminders.includes(v);
                return <button type="button" key={v} aria-pressed={on} className={'chip pill' + (on ? ' on' : '')}
                  onClick={() => set('reminders', on ? draft.reminders.filter(x => x !== v) : [...draft.reminders, v])}>{l}</button>;
              })}
            </div>
          </fieldset>
          <label>Notas<textarea rows={2} value={draft.notes || ''} onChange={e => set('notes', e.target.value)} /></label>
          <div className="row">
            <button disabled={busy}>{busy ? 'Guardando…' : 'Guardar'}</button>
            <button type="button" className="ghost" onClick={() => { setDraft(null); setConfirmDel(false); }}>Cancelar</button>
            {draft.id && <button type="button" className={confirmDel ? 'danger' : 'ghost'} onClick={remove}>{confirmDel ? '¿Seguro?' : 'Borrar'}</button>}
          </div>
        </form>
      )}

      <section className="card">
        <div className="row between nowrap">
          <button className="ghost" aria-label="Mes anterior" onClick={() => moveMonth(-1)}>‹</button>
          <h2 className="cap" style={{ margin: 0 }}>{MONTHS[ym.m - 1]} {ym.y}</h2>
          <button className="ghost" aria-label="Mes siguiente" onClick={() => moveMonth(1)}>›</button>
        </div>
        <div className="month">
          {WEEKDAYS.map((w, i) => <span key={i} className="wd">{w}</span>)}
          {cells.map((d, i) => d === null ? <span key={'b' + i} /> : (
            <button type="button" key={d} onClick={() => setSelected(d)} aria-pressed={d === selected}
              className={'day' + (d === selected ? ' sel' : '') + (d === today ? ' today' : '')}
              aria-label={`${fmtLong(d)}${monthOcc[d]?.length ? `, ${monthOcc[d].length} eventos` : ''}`}>
              <span>{Number(d.slice(8))}</span>
              <span className="dots">{(monthOcc[d] || []).slice(0, 3).map(o => <i key={o.key} style={{ background: o.color }} />)}</span>
            </button>
          ))}
        </div>
        <div className="row between">
          <p className="muted small cap">{fmtLong(selected)}</p>
          {selected !== today && <button className="ghost small" onClick={goToday}>Hoy</button>}
        </div>
        {dayOcc.length === 0 ? <p className="muted small">Nada este día.</p> : <ul className="evlist">{dayOcc.map(o => <Item key={o.key} o={o} />)}</ul>}
      </section>

      <h2>Próximos 30 días</h2>
      {upcoming.length === 0
        ? <p className="muted">Nada en los próximos 30 días.</p>
        : <ul className="evlist card">{upcoming.map(o => <Item key={o.key} o={o} showDate />)}</ul>}
      <p className="muted small">Los cumpleaños salen de <Link to="/familia">Personas</Link>. Para cambiarlos, edita la fecha de nacimiento ahí.</p>
    </>
  );
}
