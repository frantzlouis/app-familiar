import type { ReactNode } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useSession } from '../lib/session';

export default function Layout({ children }: { children: ReactNode }) {
  const { membership, signOut } = useSession();
  const { pathname } = useLocation();
  return (
    <div className="shell">
      <header className="top">
        {pathname === '/'
          ? <span className="brand">{membership?.family_name}</span>
          : <Link to="/" className="back">‹ Inicio</Link>}
        <span className="who">{membership?.display_name || membership?.email}</span>
        <button className="link" onClick={signOut}>Salir</button>
      </header>
      <main className="page">{children}</main>
    </div>
  );
}
