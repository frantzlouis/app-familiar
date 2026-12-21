import { Link } from 'react-router-dom';
import { useSession } from '../lib/session';
import Icon from '../components/Icon';

export default function Mas() {
  const { membership, signOut } = useSession();
  const roles = [membership?.is_admin && 'Administrador', membership?.is_manager && 'Gerente'].filter(Boolean).join(' · ') || 'Solo lectura';
  const items: [string, string, string, string, boolean][] = [
    ['/familia', 'Personas', 'Familia cercana, familia grande y cumpleaños', 'people', true],
    ['/avisos', 'Avisos en este celular', 'Notificaciones del calendario', 'bell', true],
    ['/usuarios', 'Usuarios y roles', 'Quién entra a la app y qué puede hacer', 'shield', !!membership?.is_admin]
  ];
  return (
    <>
      <h1>Más</h1>
      <p className="muted">{membership?.display_name || membership?.email} · {roles}</p>
      <ul className="menu card">
        {items.filter(i => i[4]).map(([to, t, s, ic]) => (
          <li key={to}><Link to={to}><span className="mi-sm"><Icon name={ic} size={20} /></span><span className="mt"><b>{t}</b><small className="muted">{s}</small></span><Icon name="chevron" size={18} /></Link></li>
        ))}
      </ul>
      <button className="ghost" style={{ width: '100%' }} onClick={signOut}><Icon name="out" size={18} /> Salir</button>
    </>
  );
}
