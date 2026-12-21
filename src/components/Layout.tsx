import type { ReactNode } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import Icon from './Icon';

const TABS: [string, string, string][] = [['/', 'Inicio', 'home'], ['/calendario', 'Calendario', 'cal'], ['/familia', 'Familia', 'people'], ['/mas', 'Más', 'menu']];

export default function Layout({ children }: { children: ReactNode }) {
  const { pathname } = useLocation();
  const nav = useNavigate();
  const isTab = TABS.some(t => t[0] === pathname);
  return (
    <div className="shell">
      {pathname !== '/' && (
        <header className="top">
          {isTab
            ? <Link to="/" className="back"><Icon name="back" size={20} /> Inicio</Link>
            : <button className="back" onClick={() => (window.history.length > 1 ? nav(-1) : nav('/'))}><Icon name="back" size={20} /> Atrás</button>}
        </header>
      )}
      <main className={pathname === '/' ? 'page home' : 'page'}>{children}</main>
      <nav className="tabbar" aria-label="Navegación principal">
        {TABS.map(([to, label, icon]) => (
          <NavLink key={to} to={to} end={to === '/'} className={({ isActive }) => (isActive ? 'on' : '')}>
            <Icon name={icon} /> <span>{label}</span>
          </NavLink>
        ))}
      </nav>
    </div>
  );
}
