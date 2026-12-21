import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { supabase } from '../lib/supabase';
import { useSession } from '../lib/session';
import type { Person } from '../lib/types';
import { deleteLinkedEvent, syncEvent } from '../lib/eventSync';
import { addDays, fmtShort, todayStr } from '../lib/creighton';

export type Doc = {
  id: string; title: string; category: string; tags: string[]; person_id: string | null;
  file_path: string | null; file_name: string | null; mime: string | null; size_bytes: number | null;
  issue_date: string | null; expiry_date: string | null; notes: string | null; event_id: string | null;
};

export const DOC_CATS: [string, string][] = [
  ['salud', 'Salud'], ['personales', 'Personales'], ['trabajo', 'Trabajo'], ['financieros', 'Financieros'],
  ['casa_auto', 'Casa y auto'], ['escuela', 'Escuela'], ['otro', 'Otros']
];
const TITLE_HINTS = ['INE', 'Acta de nacimiento', 'CURP', 'Pasaporte', 'Licencia de manejo', 'Cartilla de vacunación', 'Póliza de gastos médicos mayores', 'Contrato de trabajo', 'Recibo de nómina', 'Factura', 'Tarjeta de circulación', 'Póliza del auto', 'Comprobante de domicilio', 'Boleta de calificaciones', 'Escrituras', 'Contrato de crédito'];
const TAG_HINTS = ['Prestación del trabajo', 'Original en casa', 'Vigente', 'Copia'];
const BUCKET = 'documentos';
const MAX = 20 * 1024 * 1024;

type Draft = { id?: string; title: string; category: string; person_id: string; tags: string; issue_date: string; expiry_date: string; notes: string; file: File | null; old?: Doc };
const blank = (category = 'personales'): Draft => ({ title: '', category, person_id: '', tags: '', issue_date: '', expiry_date: '', notes: '', file: null });
const safeName = (n: string) => n.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-zA-Z0-9._-]+/g, '_').slice(-80);
const kb = (n: number | null) => (n == null ? '' : n > 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

export default function Documentos() {
  const { membership } = useSession();
  const fid = membership!.family_id;
  const canEdit = !!membership?.is_manager;
  const [docs, setDocs] = useState<Doc[]>([]);
  const [urls, setUrls] = useState<Record<string, string>>({});
  const [people, setPeople] = useState<Person[]>([]);
  const [cat, setCat] = useState('');
  const [q, setQ] = useState('');
  const [draft, setDraft] = useState<Draft | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmDel, setConfirmDel] = useState(false);
  const [msg, setMsg] = useState<{ text: string; err?: boolean } | null>(null);

  const load = useCallback(async () => {
    const [d, p] = await Promise.all([
      supabase.from('documents').select('*').order('title'),
      supabase.from('people').select('*').order('full_name')
    ]);
    if (d.error || p.error) { setMsg({ text: (d.error || p.error)!.message, err: true }); return; }
    const list = d.data as Doc[];
    setDocs(list); setPeople(p.data as Person[]);
    // Enlaces temporales (1 hora) para abrir los archivos privados
    const paths = list.map(x => x.file_path).filter(Boolean) as string[];
    if (paths.length) {
      const { data } = await supabase.storage.from(BUCKET).createSignedUrls(paths, 3600);
      setUrls(Object.fromEntries((data ?? []).filter(x => x.signedUrl && x.path).map(x => [x.path as string, x.signedUrl as string])));
    }
  }, []);
  useEffect(() => { load(); }, [load]);

  const personOpts = people.filter(p => p.circle === 'nuclear').map(p => [p.id, p.nickname || p.full_name] as [string, string]);
  const nameOf = (id: string | null) => (id ? personOpts.find(o => o[0] === id)?.[1] ?? '' : 'Familia');
  const catName = (c: string) => DOC_CATS.find(x => x[0] === c)?.[1] ?? c;
  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setDraft(d => ({ ...d!, [k]: v }));

  const list = useMemo(() => docs.filter(d => (!cat || d.category === cat) &&
    (!q || `${d.title} ${d.tags.join(' ')} ${d.notes ?? ''} ${nameOf(d.person_id)}`.toLowerCase().includes(q.toLowerCase()))),
  [docs, cat, q]); // eslint-disable-line react-hooks/exhaustive-deps
  const expiring = docs.filter(d => d.expiry_date && d.expiry_date <= addDays(todayStr(), 60)).sort((a, b) => a.expiry_date!.localeCompare(b.expiry_date!));

  function edit(d: Doc) {
    setDraft({ id: d.id, title: d.title, category: d.category, person_id: d.person_id ?? '', tags: d.tags.join(', '), issue_date: d.issue_date ?? '', expiry_date: d.expiry_date ?? '', notes: d.notes ?? '', file: null, old: d });
    setConfirmDel(false); setMsg(null); window.scrollTo(0, 0);
  }

  async function save(e: FormEvent) {
    e.preventDefault();
    if (!draft) return;
    if (!draft.id && !draft.file) { setMsg({ text: 'Elige el archivo (foto o PDF).', err: true }); return; }
    if (draft.file && draft.file.size > MAX) { setMsg({ text: 'El archivo pesa más de 20 MB. Toma la foto con menor calidad o comprime el PDF.', err: true }); return; }
    setBusy(true); setMsg(null);
    try {
      let fileInfo = {};
      if (draft.file) {
        const path = `${fid}/${crypto.randomUUID()}-${safeName(draft.file.name || 'archivo')}`;
        const { error } = await supabase.storage.from(BUCKET).upload(path, draft.file, { contentType: draft.file.type || undefined, upsert: false });
        if (error) throw error;
        fileInfo = { file_path: path, file_name: draft.file.name, mime: draft.file.type || null, size_bytes: draft.file.size };
        if (draft.old?.file_path) await supabase.storage.from(BUCKET).remove([draft.old.file_path]);
      }
      const row = {
        family_id: fid, title: draft.title.trim(), category: draft.category, person_id: draft.person_id || null,
        tags: draft.tags.split(',').map(t => t.trim()).filter(Boolean), issue_date: draft.issue_date || null,
        expiry_date: draft.expiry_date || null, notes: draft.notes.trim() || null, ...fileInfo
      };
      const { data, error } = draft.id
        ? await supabase.from('documents').update(row).eq('id', draft.id).select().single()
        : await supabase.from('documents').insert(row).select().single();
      if (error) throw error;
      const saved = data as Doc;
      await syncEvent('documents', saved, fid, saved.expiry_date ? {
        title: `Vence: ${saved.title}${saved.person_id ? ` (${nameOf(saved.person_id)})` : ''}`,
        kind: 'otro', start_date: saved.expiry_date, all_day: true, reminders: [43200, 10080]
      } : null);
      setDraft(null); setMsg({ text: 'Documento guardado ✓' }); load();
    } catch (err) {
      setMsg({ text: (err as Error).message, err: true });
    } finally { setBusy(false); }
  }

  async function remove() {
    if (!draft?.old) return;
    if (!confirmDel) { setConfirmDel(true); return; }
    const d = draft.old;
    const { error } = await supabase.from('documents').delete().eq('id', d.id);
    if (error) { setMsg({ text: error.message, err: true }); return; }
    if (d.file_path) await supabase.storage.from(BUCKET).remove([d.file_path]);
    await deleteLinkedEvent(d);
    setDraft(null); setConfirmDel(false); setMsg({ text: 'Documento borrado' }); load();
  }

  return (
    <>
      <div className="row between">
        <h1>Documentos</h1>
        {canEdit && !draft && <button onClick={() => { setDraft(blank(cat || 'personales')); setConfirmDel(false); setMsg(null); }}>+ Documento</button>}
      </div>
      <p className="muted small">Los archivos se guardan en privado: solo los usuarios de la familia los pueden abrir.</p>
      {msg && <p className={msg.err ? 'err' : 'muted'} role="status">{msg.text}</p>}

      {draft && (
        <form className="card stack" onSubmit={save}>
          <h2 style={{ margin: 0 }}>{draft.id ? 'Editar documento' : 'Nuevo documento'}</h2>
          <label>{draft.id ? 'Reemplazar archivo (opcional)' : 'Archivo (foto o PDF)'}
            <input type="file" accept="application/pdf,image/*" onChange={e => set('file', e.target.files?.[0] ?? null)} />
            {draft.old?.file_name && !draft.file && <small className="muted">Actual: {draft.old.file_name}</small>}
          </label>
          <label>Nombre<input required list="doc-titles" value={draft.title} onChange={e => set('title', e.target.value)} placeholder="INE, Póliza de gastos médicos…" />
            <datalist id="doc-titles">{TITLE_HINTS.map(t => <option key={t} value={t} />)}</datalist></label>
          <label>Categoría<select value={draft.category} onChange={e => set('category', e.target.value)}>{DOC_CATS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
          <label>De quién<select value={draft.person_id} onChange={e => set('person_id', e.target.value)}><option value="">Familia</option>{personOpts.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
          <label>Etiquetas (separadas por coma)<input list="doc-tags" value={draft.tags} onChange={e => set('tags', e.target.value)} placeholder="Prestación del trabajo, Original en casa" />
            <datalist id="doc-tags">{TAG_HINTS.map(t => <option key={t} value={t} />)}</datalist></label>
          <div className="row">
            <label style={{ flex: 1 }}>Fecha de emisión<input type="date" value={draft.issue_date} onChange={e => set('issue_date', e.target.value)} /></label>
            <label style={{ flex: 1 }}>Vence<input type="date" value={draft.expiry_date} onChange={e => set('expiry_date', e.target.value)} /></label>
          </div>
          <small className="muted">Si tiene fecha de vencimiento, se agrega al Calendario con aviso un mes y una semana antes.</small>
          <label>Notas<textarea rows={2} value={draft.notes} onChange={e => set('notes', e.target.value)} placeholder="Dónde está el original, número de póliza…" /></label>
          <div className="row">
            <button disabled={busy}>{busy ? 'Subiendo…' : 'Guardar'}</button>
            <button type="button" className="ghost" onClick={() => setDraft(null)}>Cancelar</button>
            {draft.id && <button type="button" className={confirmDel ? 'danger' : 'ghost'} onClick={remove}>{confirmDel ? '¿Seguro? Se borra el archivo' : 'Borrar'}</button>}
          </div>
        </form>
      )}

      {expiring.length > 0 && (
        <section className="card">
          <h2 style={{ marginTop: 0 }}>Por vencer (60 días)</h2>
          <ul className="plain-list">{expiring.map(d => <li key={d.id} className="row between nowrap"><span>{d.title} · {nameOf(d.person_id)}</span><b className={d.expiry_date! < todayStr() ? 'err' : ''}>{d.expiry_date! < todayStr() ? 'Venció ' : ''}{fmtShort(d.expiry_date!)}</b></li>)}</ul>
        </section>
      )}

      <input aria-label="Buscar documento" placeholder="Buscar…" value={q} onChange={e => setQ(e.target.value)} style={{ width: '100%' }} />
      <div className="chips" role="group" aria-label="Categoría" style={{ margin: '10px 0' }}>
        <button type="button" aria-pressed={!cat} className={'chip pill' + (!cat ? ' on' : '')} onClick={() => setCat('')}>Todos</button>
        {DOC_CATS.map(([v, l]) => <button type="button" key={v} aria-pressed={cat === v} className={'chip pill' + (cat === v ? ' on' : '')} onClick={() => setCat(cat === v ? '' : v)}>{l} <small>({docs.filter(d => d.category === v).length})</small></button>)}
      </div>

      {list.length === 0 ? <p className="muted">{docs.length ? 'Ningún documento coincide.' : 'Todavía no hay documentos. Suban la primera foto o PDF.'}</p> : (
        <ul className="list">
          {list.map(d => {
            const url = d.file_path ? urls[d.file_path] : undefined;
            return (
              <li key={d.id}>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <b>{d.title}</b>
                  <div><small className="muted">{[catName(d.category), nameOf(d.person_id), d.expiry_date ? `Vence ${fmtShort(d.expiry_date)}` : null, kb(d.size_bytes)].filter(Boolean).join(' · ')}</small></div>
                  {d.tags.length > 0 && <div className="chips" style={{ marginTop: 4 }}>{d.tags.map(t => <span key={t} className="tag" style={{ marginLeft: 0 }}>{t}</span>)}</div>}
                </div>
                <div className="row nowrap">
                  {url && <a className="btn-link" href={url} target="_blank" rel="noreferrer">Abrir</a>}
                  {canEdit && <button className="ghost small" onClick={() => edit(d)}>Editar</button>}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}
