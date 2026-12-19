import { useCallback, useEffect, useMemo, useState } from 'react';
import { supabase } from '../lib/supabase';
import { useSession } from '../lib/session';
import {
  BLEEDING, DESC, FREQ, MUCUS, STICKERS, addDays, buildCycles, codeText, cycleOf, emptyEntry,
  fmtLong, fmtShort, normalize, peakCount, suggest, todayStr, type Entry, type Option
} from '../lib/creighton';

type Tab = 'registro' | 'grafica';
type Msg = { text: string; err?: boolean } | null;

function Chips({ opts, value, onChange, disabled }: { opts: Option[]; value: string | null; onChange: (v: string | null) => void; disabled?: boolean }) {
  return (
    <div className="chips">
      {opts.map(([v, l]) => {
        const on = value === v;
        return (
          <button type="button" key={v} disabled={disabled} aria-pressed={on} className={'chip' + (on ? ' on' : '')} onClick={() => onChange(on ? null : v)}>
            <b>{v}</b><small>{l}</small>
          </button>
        );
      })}
    </div>
  );
}

function MultiChips({ opts, value, onChange, disabled }: { opts: Option[]; value: string[]; onChange: (v: string[]) => void; disabled?: boolean }) {
  return (
    <div className="chips">
      {opts.map(([v, l]) => {
        const on = value.includes(v);
        return (
          <button type="button" key={v} disabled={disabled} aria-pressed={on} className={'chip' + (on ? ' on' : '')} onClick={() => onChange(on ? value.filter(x => x !== v) : [...value, v])}>
            <b>{v}</b><small>{l}</small>
          </button>
        );
      })}
    </div>
  );
}

const Baby = ({ s }: { s: string | null }) => (s?.endsWith('_bebe') ? <span aria-label="bebé">👶</span> : null);

export default function Creighton() {
  const { membership } = useSession();
  const canEdit = !!membership?.is_manager;
  const [tab, setTab] = useState<Tab>('registro');
  const [entries, setEntries] = useState<Record<string, Entry>>({});
  const [ready, setReady] = useState(false);
  const [date, setDate] = useState(todayStr());
  const [form, setForm] = useState<Entry>(emptyEntry(todayStr()));
  const [msg, setMsg] = useState<Msg>(null);
  const [busy, setBusy] = useState(false);
  const [confirmDel, setConfirmDel] = useState(false);
  const [importText, setImportText] = useState('');

  const load = useCallback(async () => {
    const { data, error } = await supabase.from('creighton_entries').select('*').order('entry_date');
    if (error) { setMsg({ text: error.message, err: true }); return; }
    setEntries(Object.fromEntries((data as Entry[]).map(e => [e.entry_date, e])));
    setReady(true);
  }, []);

  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    const onVis = () => { if (!document.hidden) load(); };
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, [load]);

  // Cargar el formulario al cambiar de día (no al recargar datos, para no borrar lo que se está escribiendo)
  useEffect(() => {
    if (!ready) return;
    const e = entries[date];
    setForm(e ? { ...e, descriptors: e.descriptors || [] } : emptyEntry(date));
    setConfirmDel(false);
    setMsg(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [date, ready]);

  const set = <K extends keyof Entry>(k: K, v: Entry[K]) => setForm(f => ({ ...f, [k]: v }));
  const existing = entries[date];
  const cycles = useMemo(() => buildCycles(entries), [entries]);

  const info = useMemo(() => {
    const parts: string[] = [];
    if (form.new_cycle) parts.push('Día 1 del ciclo');
    else { const c = cycleOf(entries, date); if (c) parts.push(`Ciclo ${c.n} · Día ${c.day}`); }
    const pc = peakCount(entries, date); if (pc) parts.push(`Pico +${pc}`);
    if (existing?.updated_by) parts.push(`Editado por ${existing.updated_by}`);
    if (!existing) parts.push('Sin registro');
    return parts.join(' · ');
  }, [entries, date, form.new_cycle, existing]);

  const sug = suggest(entries, date, form.bleeding, form.mucus);
  const sugName = sug ? STICKERS.find(s => s[0] === sug)![1] : null;

  async function save() {
    if (!membership) return;
    setBusy(true); setMsg(null);
    const row = {
      family_id: membership.family_id,
      entry_date: date,
      new_cycle: form.new_cycle,
      bleeding: form.bleeding,
      mucus: form.mucus,
      descriptors: form.descriptors,
      frequency: form.frequency,
      sticker: form.sticker,
      is_peak: form.is_peak,
      intercourse: form.intercourse,
      notes: form.notes?.trim() || null
    };
    const { data, error } = await supabase.from('creighton_entries')
      .upsert(row, { onConflict: 'family_id,entry_date' }).select().single();
    setBusy(false);
    if (error) { setMsg({ text: error.message, err: true }); return; }
    setEntries(m => ({ ...m, [date]: data as Entry }));
    setMsg({ text: form.sticker ? 'Guardado ✓' : 'Guardado ✓ (sin calcomanía todavía)' });
  }

  async function remove() {
    if (!confirmDel) { setConfirmDel(true); return; }
    const { error } = await supabase.from('creighton_entries').delete().eq('family_id', membership!.family_id).eq('entry_date', date);
    if (error) { setMsg({ text: error.message, err: true }); return; }
    setEntries(m => { const c = { ...m }; delete c[date]; return c; });
    setForm(emptyEntry(date)); setConfirmDel(false); setMsg({ text: 'Registro borrado' });
  }

  function exportJSON() {
    const data = Object.values(entries).sort((a, b) => a.entry_date.localeCompare(b.entry_date))
      .map(({ id, family_id, ...rest }) => rest);
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `creighton-${todayStr()}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  async function importJSON() {
    if (!membership) return;
    let raw: unknown;
    try { raw = JSON.parse(importText); } catch { setMsg({ text: 'El texto no es un JSON válido.', err: true }); return; }
    const rows = (Array.isArray(raw) ? raw : []).map(normalize).filter((e): e is Entry => !!e)
      .map(e => ({ ...e, family_id: membership.family_id }));
    if (!rows.length) { setMsg({ text: 'No encontré registros en ese respaldo.', err: true }); return; }
    setBusy(true);
    const { error } = await supabase.from('creighton_entries').upsert(rows, { onConflict: 'family_id,entry_date' });
    setBusy(false);
    if (error) { setMsg({ text: error.message, err: true }); return; }
    setImportText(''); setMsg({ text: `Importados ${rows.length} días ✓` }); load();
  }

  function openDay(d: string) { setDate(d); setTab('registro'); window.scrollTo(0, 0); }

  return (
    <>
      <h1>Fertilidad (Creighton)</h1>
      <nav className="tabs" aria-label="Secciones">
        <button className={tab === 'registro' ? 'active' : ''} onClick={() => setTab('registro')}>Registro</button>
        <button className={tab === 'grafica' ? 'active' : ''} onClick={() => setTab('grafica')}>Gráfica</button>
      </nav>

      {tab === 'registro' && (
        <>
          <section className="card">
            <div className="row nowrap">
              <button className="ghost" aria-label="Día anterior" onClick={() => setDate(addDays(date, -1))}>‹</button>
              <input type="date" value={date} onChange={e => e.target.value && setDate(e.target.value)} style={{ flex: 1 }} aria-label="Fecha" />
              <button className="ghost" aria-label="Día siguiente" onClick={() => setDate(addDays(date, 1))}>›</button>
            </div>
            <p className="muted small cap">{fmtLong(date)}</p>
            <p className="muted small">{info}</p>
            <label className="check"><input type="checkbox" disabled={!canEdit} checked={form.new_cycle} onChange={e => set('new_cycle', e.target.checked)} /> Día 1 de un nuevo ciclo</label>
          </section>

          <section className="card"><h2>Sangrado</h2><Chips opts={BLEEDING} value={form.bleeding} onChange={v => set('bleeding', v)} disabled={!canEdit} /></section>

          <section className="card">
            <h2>Observación</h2><Chips opts={MUCUS} value={form.mucus} onChange={v => set('mucus', v)} disabled={!canEdit} />
            <h2>Color / consistencia</h2><MultiChips opts={DESC} value={form.descriptors} onChange={v => set('descriptors', v)} disabled={!canEdit} />
            <h2>Frecuencia</h2><Chips opts={FREQ} value={form.frequency} onChange={v => set('frequency', v)} disabled={!canEdit} />
          </section>

          <section className="card">
            <h2>Calcomanía</h2>
            <div className="chips">
              {STICKERS.map(([v, l, h]) => {
                const on = form.sticker === v;
                return (
                  <button type="button" key={v} disabled={!canEdit} aria-pressed={on} className={'chip sticker-chip' + (on ? ' on' : '')} onClick={() => set('sticker', on ? null : v)}>
                    <i className={'sw s-' + v}><Baby s={v} /></i>
                    <span><b>{l}</b><small>{h}</small></span>
                  </button>
                );
              })}
            </div>
            {sug && canEdit && (
              <p className="muted small">
                Sugerencia: <b>{sugName}</b>{' '}
                <button type="button" className="ghost small" onClick={() => set('sticker', sug)}>Usar</button>
                <br />Confírmenla según lo que les enseñó su instructora.
              </p>
            )}
          </section>

          <section className="card stack">
            <label className="check"><input type="checkbox" disabled={!canEdit} checked={form.is_peak} onChange={e => set('is_peak', e.target.checked)} /> Día Pico (P)</label>
            <label className="check"><input type="checkbox" disabled={!canEdit} checked={form.intercourse} onChange={e => set('intercourse', e.target.checked)} /> Relación (I)</label>
            <label>Notas<textarea rows={2} disabled={!canEdit} value={form.notes || ''} onChange={e => set('notes', e.target.value)} /></label>
          </section>

          {canEdit && (
            <div className="actions">
              {existing && <button className={confirmDel ? 'danger' : 'ghost'} onClick={remove}>{confirmDel ? '¿Seguro?' : 'Borrar'}</button>}
              <button onClick={save} disabled={busy} style={{ flex: 1 }}>{busy ? 'Guardando…' : 'Guardar'}</button>
            </div>
          )}
          {msg && <p className={msg.err ? 'err' : 'muted'}>{msg.text}</p>}
        </>
      )}

      {tab === 'grafica' && (
        <>
          <section className="card">
            {!cycles.length ? (
              <p className="muted">Aún no hay registros. Empiecen marcando el día 1 del ciclo actual.</p>
            ) : (
              <div className="chart-wrap">
                <table className="chart">
                  <thead>
                    <tr><th className="cyc"></th>{Array.from({ length: Math.max(...cycles.map(c => c.days.length)) }, (_, i) => <th key={i}>{i + 1}</th>)}</tr>
                  </thead>
                  <tbody>
                    {cycles.map((c, ci) => ci).reverse().map(ci => {
                      const c = cycles[ci];
                      let since = -1;
                      return (
                        <tr key={c.start}>
                          <th className="cyc">Ciclo {ci + 1}<br /><span className="muted">{fmtShort(c.start)} · {c.days.length} d</span></th>
                          {c.days.map(d => {
                            const e = entries[d];
                            let lab = '';
                            if (e?.is_peak) { lab = 'P'; since = 0; }
                            else if (since >= 0) { since++; if (since <= 3) lab = String(since); else since = -1; }
                            const cls = e ? (e.sticker ? 's-' + e.sticker : 's-none') : 's-empty';
                            return (
                              <td key={d} className={'cell ' + cls + (d === todayStr() ? ' today' : '')} title={fmtShort(d) + (e?.notes ? ' – ' + e.notes : '')}>
                                <button type="button" onClick={() => openDay(d)} aria-label={`Abrir ${fmtShort(d)}`}>
                                  <span className="pk">{lab}</span>
                                  <span className="baby"><Baby s={e?.sticker ?? null} /></span>
                                  <span className="code">{codeText(e)}</span>
                                  {e?.intercourse && <span className="icx">I</span>}
                                </button>
                              </td>
                            );
                          })}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
            <div className="legend">
              <span><i className="sw s-roja" />Sangrado</span>
              <span><i className="sw s-verde" />Seco</span>
              <span><i className="sw s-blanca_bebe">👶</i>Moco</span>
              <span><i className="sw s-verde_bebe">👶</i>Post-Pico seco</span>
              <span><i className="sw s-amarilla" />PBI</span>
              <span>P = Pico · 1-2-3 = conteo · I = relación</span>
            </div>
            <p className="muted small">Toca un día para registrarlo o corregirlo. El ciclo más reciente va arriba.</p>
          </section>

          <section className="card stack">
            <h2>Respaldo</h2>
            <button className="ghost" onClick={exportJSON}>Descargar respaldo (JSON)</button>
            {canEdit && (
              <>
                <label>Importar respaldo (por ejemplo, el que copiaron de la demo)
                  <textarea rows={3} value={importText} onChange={e => setImportText(e.target.value)} placeholder='[{"entry_date":"2026-12-01", ...}]' />
                </label>
                <button onClick={importJSON} disabled={busy || !importText.trim()}>Importar</button>
              </>
            )}
            {msg && <p className={msg.err ? 'err' : 'muted'}>{msg.text}</p>}
          </section>
        </>
      )}
    </>
  );
}
