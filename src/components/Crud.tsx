import { useState, type FormEvent, type ReactNode } from 'react';
import { supabase } from '../lib/supabase';

// Lista + formulario genérico para tablas sencillas de un módulo.
export type Field = {
  key: string;
  label: string;
  type: 'text' | 'money' | 'percent' | 'number' | 'select' | 'date' | 'time' | 'day' | 'textarea' | 'last4' | 'weekdays' | 'checkbox' | 'multi';
  options?: [string, string][];
  required?: boolean;
  placeholder?: string;
  help?: string;
  list?: string[];          // sugerencias para un campo de texto
  showIf?: (draft: Record<string, any>) => boolean;
  numeric?: boolean;        // guardar como número aunque sea una lista
};

type Row = { id: string } & Record<string, any>;

type Props = {
  table: string;
  rows: Row[];
  fields: Field[];
  familyId: string;
  canEdit: boolean;
  addLabel: string;
  empty: string;
  intro?: ReactNode;
  defaults?: Record<string, any>;
  summary: (r: Row) => { title: string; sub?: string; right?: string };
  extra?: (r: Row) => ReactNode;
  reload: () => void;
  onSaved?: (row: Row) => Promise<void>;
  onDeleted?: (row: Row) => Promise<void>;
};

const NUMERIC = new Set(['money', 'percent', 'number', 'day']);

export default function Crud(p: Props) {
  const [draft, setDraft] = useState<Record<string, any> | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ text: string; err?: boolean } | null>(null);
  const [confirmDel, setConfirmDel] = useState(false);

  const open = (r?: Row) => {
    const base: Record<string, any> = r ? { ...r } : { ...(p.defaults ?? {}) };
    for (const f of p.fields) if (base[f.key] == null) base[f.key] = f.type === 'weekdays' || f.type === 'multi' ? [] : f.type === 'checkbox' ? false : '';
    setDraft(base); setConfirmDel(false); setMsg(null);
  };
  const set = (k: string, v: any) => setDraft(d => ({ ...d!, [k]: v }));

  async function save(e: FormEvent) {
    e.preventDefault();
    if (!draft) return;
    setBusy(true); setMsg(null);
    const row: Record<string, any> = { family_id: p.familyId };
    for (const f of p.fields) {
      if (f.showIf && !f.showIf(draft)) { row[f.key] = f.type === 'weekdays' || f.type === 'multi' ? [] : f.type === 'checkbox' ? false : null; continue; }
      const v = draft[f.key];
      if (f.type === 'weekdays' || f.type === 'multi') { row[f.key] = Array.isArray(v) ? v : []; continue; }
      if (f.type === 'checkbox') { row[f.key] = !!v; continue; }
      row[f.key] = v === '' || v == null ? null : NUMERIC.has(f.type) || f.numeric ? Number(v) : typeof v === 'string' ? v.trim() : v;
    }
    const q = draft.id
      ? supabase.from(p.table).update(row).eq('id', draft.id).select().single()
      : supabase.from(p.table).insert(row).select().single();
    const { data, error } = await q;
    if (error) { setBusy(false); setMsg({ text: error.message, err: true }); return; }
    try { await p.onSaved?.(data as Row); } catch (err) { setMsg({ text: (err as Error).message, err: true }); }
    setBusy(false); setDraft(null); p.reload();
  }

  async function remove() {
    if (!draft?.id) return;
    if (!confirmDel) { setConfirmDel(true); return; }
    const { error } = await supabase.from(p.table).delete().eq('id', draft.id);
    if (error) { setMsg({ text: error.message, err: true }); return; }
    await p.onDeleted?.(draft as Row).catch(() => null);
    setDraft(null); p.reload();
  }

  const input = (f: Field) => {
    const v = draft![f.key] ?? '';
    const common = { id: `f-${p.table}-${f.key}`, required: f.required, placeholder: f.placeholder };
    switch (f.type) {
      case 'select':
        return <select {...common} value={v} onChange={e => set(f.key, e.target.value)}>
          {!f.required && <option value="">—</option>}
          {f.options!.map(([ov, ol]) => <option key={ov} value={ov}>{ol}</option>)}
        </select>;
      case 'weekdays': {
        const arr: number[] = Array.isArray(v) ? v : [];
        return <span className="chips" role="group">{['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'].map((n, i) => {
          const on = arr.includes(i);
          return <button type="button" key={n} aria-pressed={on} className={'chip pill' + (on ? ' on' : '')} onClick={() => set(f.key, on ? arr.filter(x => x !== i) : [...arr, i].sort())}>{n}</button>;
        })}</span>;
      }
      case 'multi': {
        const arr: string[] = Array.isArray(v) ? v : [];
        return <span className="chips" role="group">{f.options!.map(([ov, ol]) => {
          const on = arr.includes(ov);
          return <button type="button" key={ov} aria-pressed={on} className={'chip pill' + (on ? ' on' : '')} onClick={() => set(f.key, on ? arr.filter(x => x !== ov) : [...arr, ov])}>{ol}</button>;
        })}</span>;
      }
      case 'checkbox': return <input id={common.id} type="checkbox" checked={!!v} onChange={e => set(f.key, e.target.checked)} />;
      case 'textarea': return <textarea {...common} rows={2} value={v} onChange={e => set(f.key, e.target.value)} />;
      case 'date': return <input {...common} type="date" value={v} onChange={e => set(f.key, e.target.value)} />;
      case 'time': return <input {...common} type="time" value={typeof v === 'string' ? v.slice(0, 5) : v} onChange={e => set(f.key, e.target.value)} />;
      case 'money': return <input {...common} type="number" inputMode="decimal" min="0" step="0.01" value={v} onChange={e => set(f.key, e.target.value)} />;
      case 'percent': return <input {...common} type="number" inputMode="decimal" min="0" max="999" step="0.01" value={v} onChange={e => set(f.key, e.target.value)} />;
      case 'day': return <input {...common} type="number" inputMode="numeric" min="1" max="31" step="1" value={v} onChange={e => set(f.key, e.target.value)} />;
      case 'number': return <input {...common} type="number" value={v} onChange={e => set(f.key, e.target.value)} />;
      case 'last4': return <input {...common} inputMode="numeric" pattern="[0-9]{4}" maxLength={4} value={v} onChange={e => set(f.key, e.target.value.replace(/\D/g, ''))} />;
      default: return <>
        <input {...common} list={f.list ? `l-${p.table}-${f.key}` : undefined} value={v} onChange={e => set(f.key, e.target.value)} />
        {f.list && <datalist id={`l-${p.table}-${f.key}`}>{f.list.map(o => <option key={o} value={o} />)}</datalist>}
      </>;
    }
  };

  return (
    <>
      {p.intro}
      {p.canEdit && !draft && <button onClick={() => open()} style={{ marginBottom: 12 }}>{p.addLabel}</button>}
      {msg && <p className={msg.err ? 'err' : 'muted'}>{msg.text}</p>}

      {draft && (
        <form className="card stack" onSubmit={save}>
          {p.fields.filter(f => !f.showIf || f.showIf(draft)).map(f => (
            <label key={f.key} htmlFor={`f-${p.table}-${f.key}`}>
              {f.label}
              {input(f)}
              {f.help && <small className="muted">{f.help}</small>}
            </label>
          ))}
          <div className="row">
            <button disabled={busy}>{busy ? 'Guardando…' : 'Guardar'}</button>
            <button type="button" className="ghost" onClick={() => setDraft(null)}>Cancelar</button>
            {draft.id && <button type="button" className={confirmDel ? 'danger' : 'ghost'} onClick={remove}>{confirmDel ? '¿Seguro?' : 'Borrar'}</button>}
          </div>
        </form>
      )}

      {p.rows.length === 0
        ? <p className="muted">{p.empty}</p>
        : <ul className="list">
          {p.rows.map(r => {
            const s = p.summary(r);
            return (
              <li key={r.id} className={p.canEdit ? 'tap' : ''} onClick={() => p.canEdit && open(r)}>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <b>{s.title}</b>
                  {s.sub && <div><small className="muted">{s.sub}</small></div>}
                  {p.extra?.(r)}
                </div>
                {s.right && <b className="amount">{s.right}</b>}
              </li>
            );
          })}
        </ul>}
    </>
  );
}
