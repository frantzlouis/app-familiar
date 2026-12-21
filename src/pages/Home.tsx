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
import { dueOn, type Chore } from '../lib/chores';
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
  const [chores, setChores] = useState<{ total: number; left: number } | null>(null);

  const load = useCallback(async () => {
    const [e, p, dn, db] = await Promise.all([
      supabase.from('events').select('*'),
      supabase.from('people').select('*').not('birth_date', 'is', null),
      loadDone(),
      loadLinkedDebts()
    ]);
    setDone(dn); setDebts(db);
    const [c, cd] = await Promise.all([
      supabase.from('chores').select('*'),
      supabase.from('chore_done').select('chore_id').eq('occ_date', today)
    ]);
    if (!c.error) {
      const due = ((c.data ?? []) as Chore[]).filter(x => dueOn(x, today));
      const ok = new Set(((cd.data ?? []) as { chore_id: string }[]).map(x => x.chore_id));
      setChores({ total: due.length, left: due.filter(x => !ok.has(x.id)).length });
    }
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

        {chores && chores.total > 0 && (
          <Link to="/tareas" className="chores-today">
            <span className="ti" style={{ background: '#ECE5F6', color: '#5B3E8F' }}><Icon name="check" size={20} /></span>
            <span className="tt">Tareas de hoy</span>
            <span className="tw" style={{ color: '#5B3E8F' }}>{chores.left === 0 ? 'Todas hechas ✓' : `${chores.left} pendiente${chores.left === 1 ? '' : 's'}`}</span>
          </Link>
        )}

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
