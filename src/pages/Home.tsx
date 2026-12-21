import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { useSession } from '../lib/session';
import { addDays, diffDays, todayStr } from '../lib/creighton';
import { occurrences, type EventRow, type Occurrence } from '../lib/calendar';
import { MODULES } from '../modules';
import type { Person } from '../lib/types';
import Icon from '../components/Icon';
import DoneButton from '../components/DoneButton';
import { doneKey, loadDone, loadLinkedDebts, type DoneRow, type LinkedDebt } from '../lib/eventDone';

const when = (date: string, time: string | null) => {
  const d = diffDays(todayStr(), date);
  const day = d === 0 ? 'hoy' : d === 1 ? 'mañana' : `en ${d} días`;
  return time ? `${day} ${time}` : day;
};

export default function Home() {
  const { membership } = useSession();
  const [upcoming, setUpcoming] = useState<Occurrence[] | null>(null);
  const today = todayStr();
  const [y, m, d] = today.split('-').map(Number);
  const dateLabel = new Date(y, m - 1, d).toLocaleDateString('es-MX', { weekday: 'long', day: 'numeric', month: 'long' });

  const [done, setDone] = useState<Map<string, DoneRow>>(new Map());
  const [debts, setDebts] = useState<Map<string, LinkedDebt>>(new Map());

  const load = useCallback(async () => {
    const [e, p, dn, db] = await Promise.all([
      supabase.from('events').select('*'),
      supabase.from('people').select('*').not('birth_date', 'is', null),
      loadDone(),
      loadLinkedDebts()
    ]);
    setDone(dn); setDebts(db);
    const occ = occurrences((e.data ?? []) as EventRow[], (p.data ?? []) as Person[], today, addDays(today, 7));
    setUpcoming(occ.filter(o => !(o.event && dn.has(doneKey(o.event.id, o.date)))).slice(0, 5));
  }, [today]);
  useEffect(() => { load(); }, [load]);

  return (
    <>
      <header className="hero">
        <span className="hero-date">{dateLabel}</span>
        <h1>Hola, {membership?.display_name || 'bienvenido'}</h1>
        <span className="hero-sub">{membership?.family_name}</span>
      </header>

      <div className="home-body">
        <Link to="/economia/gastos" className="quick-add"><Icon name="plus" size={20} /> Registrar gasto</Link>

        <h2>Próximos 7 días</h2>
        {upcoming === null ? <p className="muted small">Cargando…</p>
          : upcoming.length === 0 ? <p className="muted small">Nada en los próximos 7 días. <Link to="/calendario">Agregar al calendario</Link></p>
            : (
              <ul className="today">
                {upcoming.map(o => (
                  <li key={o.key}>
                    <div className="today-row">
                    <Link to="/calendario">
                      <span className="ti" style={{ background: o.color + '22', color: o.color }}><Icon name={o.kind === 'cumple' ? 'cake' : o.kind === 'cita' ? 'cross' : o.kind === 'pago' ? 'wallet' : 'cal'} size={20} /></span>
                      <span className="tt">{o.title}</span>
                      <span className="tw" style={{ color: o.color }}>{when(o.date, o.time)}</span>
                    </Link>
                    {membership?.is_manager && o.event && <DoneButton occ={o} familyId={membership.family_id} done={done.get(doneKey(o.event.id, o.date))} debt={debts.get(o.event.id)} onChange={load} />}
                    </div>
                  </li>
                ))}
              </ul>
            )}

        <h2>Módulos</h2>
        <div className="mods">
          {MODULES.map(mod => mod.path ? (
            <Link key={mod.id} to={mod.path} className="mod">
              <span className="mi" style={{ background: mod.bg }}><Icon name={mod.icon} color={mod.fg} /></span>
              <span>{mod.short}</span>
            </Link>
          ) : (
            <div key={mod.id} className="mod off" aria-disabled="true" title={`Próximamente · Fase ${mod.phase}`}>
              <span className="mi" style={{ background: mod.bg }}><Icon name={mod.icon} color={mod.fg} /></span>
              <span>{mod.short}</span>
              <small>Pronto</small>
            </div>
          ))}
        </div>
      </div>
    </>
  );
}
