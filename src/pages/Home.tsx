import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { useSession } from '../lib/session';
import { addDays, fmtLong, todayStr } from '../lib/creighton';
import { occurrences, type EventRow, type Occurrence } from '../lib/calendar';
import { MODULES } from '../modules';
import type { Person } from '../lib/types';

export default function Home() {
  const { membership } = useSession();
  const [upcoming, setUpcoming] = useState<Occurrence[]>([]);

  useEffect(() => {
    const t = todayStr();
    Promise.all([
      supabase.from('events').select('*'),
      supabase.from('people').select('*').not('birth_date', 'is', null)
    ]).then(([e, p]) => {
      setUpcoming(occurrences((e.data ?? []) as EventRow[], (p.data ?? []) as Person[], t, addDays(t, 30)).slice(0, 4));
    });
  }, []);

  const roles = [membership?.is_admin && 'Administrador', membership?.is_manager && 'Gerente'].filter(Boolean).join(' · ');

  return (
    <>
      <h1>Hola, {membership?.display_name || 'bienvenido'}</h1>
      <p className="muted">{roles || 'Solo lectura'}</p>

      <Link to="/economia/gastos" className="quick-add">+ Registrar gasto</Link>

      {upcoming.length > 0 && (
        <Link to="/calendario" className="card upcoming">
          <h2>Próximo en el calendario</h2>
          <ul className="plain">
            {upcoming.map(o => (
              <li key={o.key}><i className="dot" style={{ background: o.color }} /> <b>{o.title}</b> · <span className="cap-inline">{fmtLong(o.date)}</span>{o.time ? ` · ${o.time}` : ''}</li>
            ))}
          </ul>
        </Link>
      )}

      <h2>Familia</h2>
      <div className="grid">
        <Link to="/familia" className="tile">
          <b>Personas</b><span>Familia cercana y familia grande, parentesco y cumpleaños</span>
        </Link>
        <Link to="/avisos" className="tile">
          <b>Avisos en este celular</b><span>Notificaciones del calendario, hora de salir y cumpleaños</span>
        </Link>
        {membership?.is_admin && (
          <Link to="/usuarios" className="tile">
            <b>Usuarios y roles</b><span>Quién entra a la app y qué puede hacer</span>
          </Link>
        )}
      </div>

      <h2>Módulos</h2>
      <div className="grid">
        {MODULES.map(m => m.path ? (
          <Link key={m.id} to={m.path} className="tile"><b>{m.name}</b><span>{m.desc}</span></Link>
        ) : (
          <div key={m.id} className="tile off" aria-disabled="true">
            <b>{m.name}</b><span>{m.desc}</span><em>Próximamente · Fase {m.phase}</em>
          </div>
        ))}
      </div>
    </>
  );
}
