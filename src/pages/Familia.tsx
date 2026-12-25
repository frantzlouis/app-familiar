import { useEffect, useState, type FormEvent } from 'react';
import { supabase } from '../lib/supabase';
import { useSession } from '../lib/session';
import { birthdayLabel } from '../lib/dates';
import type { FamilyUser, Person } from '../lib/types';

const RELACIONES = ['Yo', 'Esposa', 'Esposo', 'Hijo', 'Hija', 'Papá', 'Mamá', 'Suegro', 'Suegra', 'Hermano', 'Hermana',
  'Cuñado', 'Cuñada', 'Abuelo', 'Abuela', 'Tío', 'Tía', 'Primo', 'Prima', 'Sobrino', 'Sobrina', 'Padrino', 'Madrina', 'Amigo cercano', 'Amiga cercana'];

type Draft = Partial<Person>;
const EMPTY: Draft = { full_name: '', nickname: '', relationship: '', circle: 'nuclear', birth_date: '', notes: '', user_id: null };

export default function Familia() {
  const { membership } = useSession();
  const canEdit = !!membership?.is_manager;
  const [people, setPeople] = useState<Person[]>([]);
  const [users, setUsers] = useState<FamilyUser[]>([]);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);

  async function load() {
    const { data, error } = await supabase.from('people').select('*').order('full_name');
    if (error) setMsg(error.message); else setPeople(data as Person[]);
  }
  useEffect(() => { load(); }, []);
  useEffect(() => {
    if (!membership) return;
    supabase.from('family_users').select('*').eq('family_id', membership.family_id).order('created_at')
      .then(({ data }) => setUsers((data as FamilyUser[]) ?? []));
  }, [membership]);
  const userName = (id?: string | null) => { const u = users.find(x => x.user_id === id); return u ? (u.display_name || u.email) : null; };

  function set<K extends keyof Draft>(k: K, v: Draft[K]) { setDraft(d => ({ ...d!, [k]: v })); }

  async function save(e: FormEvent) {
    e.preventDefault();
    if (!draft || !membership) return;
    setBusy(true); setMsg('');
    const row = {
      family_id: membership.family_id,
      full_name: (draft.full_name || '').trim(),
      nickname: draft.nickname?.trim() || null,
      relationship: draft.relationship?.trim() || null,
      circle: draft.circle || 'nuclear',
      birth_date: draft.birth_date || null,
      notes: draft.notes?.trim() || null,
      user_id: draft.user_id || null
    };
    const { error } = draft.id
      ? await supabase.from('people').update(row).eq('id', draft.id)
      : await supabase.from('people').insert(row);
    setBusy(false);
    if (error) { setMsg(error.message); return; }
    setDraft(null); setMsg('Guardado ✓'); load();
  }

  async function remove(p: Person) {
    if (!window.confirm(`¿Eliminar a ${p.full_name}?`)) return;
    const { error } = await supabase.from('people').delete().eq('id', p.id);
    if (error) setMsg(error.message); else { setDraft(null); load(); }
  }

  const groups: [string, Person[]][] = [
    ['Familia cercana', people.filter(p => p.circle === 'nuclear')],
    ['Familia grande', people.filter(p => p.circle === 'extendida')]
  ];

  return (
    <>
      <div className="row between">
        <h1>Personas</h1>
        {canEdit && !draft && <button onClick={() => setDraft({ ...EMPTY })}>+ Agregar</button>}
      </div>
      {msg && <p className="muted">{msg}</p>}

      {draft && (
        <form className="card stack" onSubmit={save}>
          <h2>{draft.id ? 'Editar persona' : 'Nueva persona'}</h2>
          <label>Nombre completo
            <input required value={draft.full_name || ''} onChange={e => set('full_name', e.target.value)} />
          </label>
          <label>Cómo le dicen (opcional)
            <input value={draft.nickname || ''} onChange={e => set('nickname', e.target.value)} />
          </label>
          <label>Parentesco
            <input list="relaciones" value={draft.relationship || ''} onChange={e => set('relationship', e.target.value)} placeholder="Suegra, Cuñado, Hijo…" />
            <datalist id="relaciones">{RELACIONES.map(r => <option key={r} value={r} />)}</datalist>
          </label>
          <fieldset className="seg">
            <legend>Grupo</legend>
            <label><input type="radio" name="circle" checked={draft.circle === 'nuclear'} onChange={() => set('circle', 'nuclear')} /> Familia cercana</label>
            <label><input type="radio" name="circle" checked={draft.circle === 'extendida'} onChange={() => set('circle', 'extendida')} /> Familia grande</label>
          </fieldset>
          <label>Fecha de nacimiento
            <input type="date" value={draft.birth_date || ''} onChange={e => set('birth_date', e.target.value)} />
          </label>
          <label>Notas
            <textarea rows={2} value={draft.notes || ''} onChange={e => set('notes', e.target.value)} />
          </label>
          <label>Usa la app como (para recibir sus avisos)
            <select value={draft.user_id || ''} onChange={e => set('user_id', e.target.value || null)}>
              <option value="">No usa la app</option>
              {users.map(u => (
                <option key={u.user_id} value={u.user_id}
                  disabled={people.some(p => p.user_id === u.user_id && p.id !== draft.id)}>
                  {u.display_name || u.email}
                </option>
              ))}
            </select>
          </label>
          <div className="row">
            <button disabled={busy}>{busy ? 'Guardando…' : 'Guardar'}</button>
            <button type="button" className="ghost" onClick={() => setDraft(null)}>Cancelar</button>
            {draft.id && <button type="button" className="danger" onClick={() => remove(draft as Person)}>Eliminar</button>}
          </div>
        </form>
      )}

      {groups.map(([title, list]) => (
        <section key={title}>
          <h2>{title} <span className="muted">({list.length})</span></h2>
          {list.length === 0 && <p className="muted">Nadie todavía.</p>}
          <ul className="list">
            {list.map(p => (
              <li key={p.id} onClick={() => canEdit && setDraft({ ...p, birth_date: p.birth_date || '' })} className={canEdit ? 'tap' : ''}>
                <div>
                  <b>{p.nickname || p.full_name}</b>
                  {p.relationship && <span className="tag">{p.relationship}</span>}
                  {p.user_id && <span className="tag">📱 {userName(p.user_id) ?? 'Usa la app'}</span>}
                </div>
                {p.birth_date && <small className="muted">{birthdayLabel(p.birth_date)}</small>}
              </li>
            ))}
          </ul>
        </section>
      ))}
    </>
  );
}
