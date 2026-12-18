import { useEffect, useState, type FormEvent } from 'react';
import { supabase } from '../lib/supabase';
import { useSession } from '../lib/session';
import type { FamilyUser, Invite } from '../lib/types';

export default function Usuarios() {
  const { membership, session, refresh } = useSession();
  const fid = membership!.family_id;
  const me = session!.user.id;
  const [users, setUsers] = useState<FamilyUser[]>([]);
  const [invites, setInvites] = useState<Invite[]>([]);
  const [msg, setMsg] = useState('');
  const [inv, setInv] = useState({ email: '', display_name: '', is_admin: false, is_manager: true });

  async function load() {
    const [u, i] = await Promise.all([
      supabase.from('family_users').select('*').eq('family_id', fid).order('created_at'),
      supabase.from('family_invites').select('*').eq('family_id', fid).order('created_at')
    ]);
    if (u.error || i.error) setMsg((u.error || i.error)!.message);
    setUsers((u.data ?? []) as FamilyUser[]);
    setInvites((i.data ?? []) as Invite[]);
  }
  useEffect(() => { load(); }, []);

  async function patch(u: FamilyUser, change: Partial<FamilyUser>) {
    setMsg('');
    const { error } = await supabase.from('family_users').update(change).eq('family_id', fid).eq('user_id', u.user_id);
    if (error) setMsg(error.message);
    await load();
    if (u.user_id === me) refresh();
  }

  async function removeUser(u: FamilyUser) {
    if (!window.confirm(`¿Quitar el acceso de ${u.display_name || u.email}?`)) return;
    const { error } = await supabase.from('family_users').delete().eq('family_id', fid).eq('user_id', u.user_id);
    if (error) setMsg(error.message); else load();
  }

  async function invite(e: FormEvent) {
    e.preventDefault(); setMsg('');
    const { error } = await supabase.from('family_invites').insert({
      family_id: fid,
      email: inv.email.trim().toLowerCase(),
      display_name: inv.display_name.trim() || null,
      is_admin: inv.is_admin,
      is_manager: inv.is_manager
    });
    if (error) { setMsg(error.message); return; }
    setInv({ email: '', display_name: '', is_admin: false, is_manager: true });
    setMsg('Invitación creada. La persona solo tiene que entrar a la app con ese correo.');
    load();
  }

  async function cancelInvite(i: Invite) {
    const { error } = await supabase.from('family_invites').delete().eq('family_id', fid).eq('email', i.email);
    if (error) setMsg(error.message); else load();
  }

  return (
    <>
      <h1>Usuarios y roles</h1>
      <p className="muted"><b>Administrador:</b> maneja usuarios, roles y ajustes. <b>Gerente:</b> agrega, modifica y elimina en todos los módulos.</p>
      {msg && <p className="muted">{msg}</p>}

      <ul className="list">
        {users.map(u => (
          <li key={u.user_id}>
            <div>
              <b>{u.display_name || u.email}</b>{u.user_id === me && <span className="tag">Tú</span>}
              <div><small className="muted">{u.email}</small></div>
            </div>
            <div className="row">
              <label className="check"><input type="checkbox" checked={u.is_admin} onChange={() => patch(u, { is_admin: !u.is_admin })} /> Administrador</label>
              <label className="check"><input type="checkbox" checked={u.is_manager} onChange={() => patch(u, { is_manager: !u.is_manager })} /> Gerente</label>
              {u.user_id !== me && <button className="danger small" onClick={() => removeUser(u)}>Quitar</button>}
            </div>
          </li>
        ))}
      </ul>

      {invites.length > 0 && (
        <section>
          <h2>Invitaciones pendientes</h2>
          <ul className="list">
            {invites.map(i => (
              <li key={i.email}>
                <div><b>{i.display_name || i.email}</b><div><small className="muted">{i.email} · {[i.is_admin && 'Administrador', i.is_manager && 'Gerente'].filter(Boolean).join(' · ') || 'Solo lectura'}</small></div></div>
                <button className="ghost small" onClick={() => cancelInvite(i)}>Cancelar</button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <form className="card stack" onSubmit={invite}>
        <h2>Invitar a alguien</h2>
        <label>Correo<input type="email" required value={inv.email} onChange={e => setInv({ ...inv, email: e.target.value })} /></label>
        <label>Nombre que verá la app<input value={inv.display_name} onChange={e => setInv({ ...inv, display_name: e.target.value })} /></label>
        <div className="row">
          <label className="check"><input type="checkbox" checked={inv.is_admin} onChange={e => setInv({ ...inv, is_admin: e.target.checked })} /> Administrador</label>
          <label className="check"><input type="checkbox" checked={inv.is_manager} onChange={e => setInv({ ...inv, is_manager: e.target.checked })} /> Gerente</label>
        </div>
        <button>Crear invitación</button>
      </form>
    </>
  );
}
