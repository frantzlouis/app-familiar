import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { useSession } from '../lib/session';
import { birthdayLabel, nextBirthday } from '../lib/dates';
import { MODULES } from '../modules';
import type { Person } from '../lib/types';

export default function Home() {
  const { membership } = useSession();
  const [upcoming, setUpcoming] = useState<Person[]>([]);

  useEffect(() => {
    supabase.from('people').select('id, full_name, nickname, birth_date').not('birth_date', 'is', null)
      .then(({ data }) => {
        const list = ((data ?? []) as Person[])
          .sort((a, b) => nextBirthday(a.birth_date!).days - nextBirthday(b.birth_date!).days)
          .slice(0, 3);
        setUpcoming(list);
      });
  }, []);

  const roles = [membership?.is_admin && 'Administrador', membership?.is_manager && 'Gerente'].filter(Boolean).join(' · ');

  return (
    <>
      <h1>Hola, {membership?.display_name || 'bienvenido'}</h1>
      <p className="muted">{roles || 'Solo lectura'}</p>

      {upcoming.length > 0 && (
        <section className="card">
          <h2>Próximos cumpleaños</h2>
          <ul className="plain">
            {upcoming.map(p => (
              <li key={p.id}><b>{p.nickname || p.full_name}</b> · {birthdayLabel(p.birth_date!)}</li>
            ))}
          </ul>
        </section>
      )}

      <h2>Familia</h2>
      <div className="grid">
        <Link to="/familia" className="tile">
          <b>Personas</b><span>Familia cercana y familia grande, parentesco y cumpleaños</span>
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
