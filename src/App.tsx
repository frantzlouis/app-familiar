import { HashRouter, Navigate, Route, Routes } from 'react-router-dom';
import { configured } from './lib/supabase';
import { useSession } from './lib/session';
import Layout from './components/Layout';
import Login from './pages/Login';
import Home from './pages/Home';
import Familia from './pages/Familia';
import Usuarios from './pages/Usuarios';
import Creighton from './pages/Creighton';
import Calendario from './pages/Calendario';
import Avisos from './pages/Avisos';
import Economia from './pages/Economia';
import Salud from './pages/Salud';
import Mas from './pages/Mas';
import Recetas from './pages/Recetas';
import Tareas from './pages/Tareas';
import Documentos from './pages/Documentos';
import Hogar from './pages/Hogar';
import Profesional from './pages/Profesional';

export default function App() {
  const { session, membership, loading, error, refresh, signOut } = useSession();

  if (!configured) {
    return (
      <div className="center card">
        <h1>Falta configurar</h1>
        <p>Agrega <code>VITE_SUPABASE_URL</code> y <code>VITE_SUPABASE_ANON_KEY</code> en <code>.env.local</code> (o como secretos en GitHub) y vuelve a compilar.</p>
      </div>
    );
  }
  if (loading) return <div className="center muted">Cargando…</div>;
  if (!session) return <Login />;
  if (!membership) {
    return (
      <div className="center card">
        <h1>Sin acceso todavía</h1>
        <p>El correo <b>{session.user.email}</b> no tiene invitación a ninguna familia. Pide al administrador que te invite.</p>
        {error && <p className="err">{error}</p>}
        <div className="row">
          <button onClick={refresh}>Reintentar</button>
          <button className="ghost" onClick={signOut}>Salir</button>
        </div>
      </div>
    );
  }

  return (
    <HashRouter>
      <Layout>
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/familia" element={<Familia />} />
          <Route path="/fertilidad" element={<Creighton />} />
          <Route path="/calendario" element={<Calendario />} />
          <Route path="/avisos" element={<Avisos />} />
          <Route path="/economia" element={<Economia />} />
          <Route path="/economia/:tab" element={<Economia />} />
          <Route path="/salud" element={<Salud />} />
          <Route path="/mas" element={<Mas />} />
          <Route path="/recetas" element={<Recetas />} />
          <Route path="/tareas" element={<Tareas />} />
          <Route path="/documentos" element={<Documentos />} />
          <Route path="/hogar" element={<Hogar />} />
          <Route path="/profesional" element={<Profesional />} />
          <Route path="/usuarios" element={membership.is_admin ? <Usuarios /> : <Navigate to="/" />} />
          <Route path="*" element={<Navigate to="/" />} />
        </Routes>
      </Layout>
    </HashRouter>
  );
}
