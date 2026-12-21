import { useMemo, useState, type FormEvent } from 'react';
import { supabase } from '../../lib/supabase';
import { todayStr } from '../../lib/creighton';
import { mxn } from '../../lib/money';
import { dayLong, period, shift, sumBy, type Tx } from '../../lib/report';

type Opt = [string, string];
type Props = {
  familyId: string;
  canEdit: boolean;
  txs: Tx[];
  categories: string[];
  accounts: Opt[];
  goals: Opt[];
  people: Opt[];
  reload: () => void;
  autoFocus?: boolean;
};

const KINDS: [Tx['kind'], string][] = [['gasto', 'Gasto'], ['ahorro', 'Ahorro'], ['ingreso', 'Ingreso']];
type Draft = { id?: string; kind: Tx['kind']; amount: string; category: string; place: string; tx_date: string; account_id: string; goal_id: string; person_id: string; notes: string };
const fresh = (kind: Tx['kind'] = 'gasto', date = todayStr()): Draft =>
  ({ kind, amount: '', category: '', place: '', tx_date: date, account_id: '', goal_id: '', person_id: '', notes: '' });

export default function Gastos(p: Props) {
  const [f, setF] = useState<Draft>(fresh());
  const [more, setMore] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ text: string; err?: boolean } | null>(null);
  const [confirmDel, setConfirmDel] = useState(false);
  const [month, setMonth] = useState(todayStr());
  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setF(x => ({ ...x, [k]: v }));

  // Lugares usados antes, del más frecuente al menos
  const places = useMemo(() => sumBy(p.txs.filter(t => t.place), t => t.place!.trim()).map(x => x.key).slice(0, 30), [p.txs]);
  // Categorías: las más usadas primero, luego las del presupuesto
  const cats = useMemo(() => {
    const used = sumBy(p.txs.filter(t => t.kind === 'gasto' && t.category), t => t.category!).map(x => x.key);
    return [...new Set([...used, ...p.categories])];
  }, [p.txs, p.categories]);

  async function save(e: FormEvent) {
    e.preventDefault();
    const amount = Number(f.amount);
    if (!(amount > 0)) { setMsg({ text: 'Escribe un monto mayor a 0.', err: true }); return; }
    setBusy(true); setMsg(null);
    const row = {
      family_id: p.familyId, kind: f.kind, amount, tx_date: f.tx_date || todayStr(),
      category: f.category.trim() || null, place: f.place.trim() || null,
      account_id: f.account_id || null, goal_id: f.kind === 'ahorro' ? f.goal_id || null : null,
      person_id: f.person_id || null, notes: f.notes.trim() || null
    };
    const { error } = f.id
      ? await supabase.from('fin_transactions').update(row).eq('id', f.id)
      : await supabase.from('fin_transactions').insert(row);
    setBusy(false);
    if (error) { setMsg({ text: error.message, err: true }); return; }
    const what = f.kind === 'gasto' ? `${mxn(amount)}${row.category ? ` en ${row.category}` : ''}` : `${f.kind} de ${mxn(amount)}`;
    setMsg({ text: `Guardado ✓ ${what}` });
    setF(fresh(f.kind, row.tx_date)); setConfirmDel(false); setMore(false);
    p.reload();
  }

  async function remove() {
    if (!f.id) return;
    if (!confirmDel) { setConfirmDel(true); return; }
    const { error } = await supabase.from('fin_transactions').delete().eq('id', f.id);
    if (error) { setMsg({ text: error.message, err: true }); return; }
    setF(fresh()); setConfirmDel(false); setMsg({ text: 'Movimiento borrado' }); p.reload();
  }

  function edit(t: Tx) {
    if (!p.canEdit) return;
    setF({
      id: t.id, kind: t.kind, amount: String(t.amount), category: t.category ?? '', place: t.place ?? '', tx_date: t.tx_date,
      account_id: t.account_id ?? '', goal_id: t.goal_id ?? '', person_id: t.person_id ?? '', notes: t.notes ?? ''
    });
    setMore(!!(t.account_id || t.person_id || t.notes)); setConfirmDel(false); setMsg(null);
    window.scrollTo(0, 0);
  }

  // Movimientos del mes, agrupados por día
  const per = period('mes', month);
  const monthTx = p.txs.filter(t => t.tx_date >= per.from && t.tx_date <= per.to).sort((a, b) => b.tx_date.localeCompare(a.tx_date));
  const byDay = new Map<string, Tx[]>();
  for (const t of monthTx) byDay.set(t.tx_date, [...(byDay.get(t.tx_date) ?? []), t]);
  const monthSpent = monthTx.filter(t => t.kind === 'gasto').reduce((s, t) => s + Number(t.amount), 0);

  return (
    <>
      {p.canEdit && (
        <form className="card stack quick" onSubmit={save}>
          <div className="seg-tabs" role="group" aria-label="Tipo de movimiento">
            {KINDS.map(([k, l]) => <button type="button" key={k} aria-pressed={f.kind === k} className={f.kind === k ? 'on' : ''} onClick={() => set('kind', k)}>{l}</button>)}
          </div>
          <label>Monto
            <input className="big" type="number" inputMode="decimal" min="0" step="0.01" required autoFocus={p.autoFocus}
              value={f.amount} onChange={e => set('amount', e.target.value)} placeholder="$0" />
          </label>
          {f.kind !== 'ahorro' && (
            <div>
              <span className="lbl">Categoría</span>
              <div className="chips">
                {cats.slice(0, 12).map(c => (
                  <button type="button" key={c} aria-pressed={f.category === c} className={'chip pill' + (f.category === c ? ' on' : '')} onClick={() => set('category', f.category === c ? '' : c)}>{c}</button>
                ))}
              </div>
              <input aria-label="Otra categoría" list="tx-cats" value={f.category} onChange={e => set('category', e.target.value)} placeholder="Otra categoría…" style={{ marginTop: 8 }} />
              <datalist id="tx-cats">{cats.map(c => <option key={c} value={c} />)}</datalist>
            </div>
          )}
          {f.kind === 'ahorro' && (
            <label>¿Para qué meta?
              <select value={f.goal_id} onChange={e => set('goal_id', e.target.value)}>
                <option value="">Sin meta</option>
                {p.goals.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              </select>
              <small className="muted">Si eliges una meta, su avance sube solo.</small>
            </label>
          )}
          <label>{f.kind === 'gasto' ? '¿Dónde?' : 'Concepto'}
            <input list="tx-places" value={f.place} onChange={e => set('place', e.target.value)} placeholder={f.kind === 'gasto' ? 'Walmart, OXXO, farmacia…' : ''} />
            <datalist id="tx-places">{places.map(x => <option key={x} value={x} />)}</datalist>
          </label>
          <label>Fecha<input type="date" value={f.tx_date} onChange={e => set('tx_date', e.target.value)} /></label>
          {!more && <button type="button" className="link-btn" onClick={() => setMore(true)}>+ Cuenta, quién y nota</button>}
          {more && (
            <>
              <label>{f.kind === 'gasto' ? 'Pagado con' : 'Cuenta'}
                <select value={f.account_id} onChange={e => set('account_id', e.target.value)}>
                  <option value="">—</option>
                  {p.accounts.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                </select>
              </label>
              <label>Quién
                <select value={f.person_id} onChange={e => set('person_id', e.target.value)}>
                  <option value="">—</option>
                  {p.people.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                </select>
              </label>
              <label>Nota<input value={f.notes} onChange={e => set('notes', e.target.value)} /></label>
            </>
          )}
          <div className="row">
            <button disabled={busy} style={{ flex: 1 }}>{busy ? 'Guardando…' : f.id ? 'Guardar cambios' : 'Guardar'}</button>
            {f.id && <button type="button" className="ghost" onClick={() => { setF(fresh()); setConfirmDel(false); }}>Cancelar</button>}
            {f.id && <button type="button" className={confirmDel ? 'danger' : 'ghost'} onClick={remove}>{confirmDel ? '¿Seguro?' : 'Borrar'}</button>}
          </div>
          {msg && <p className={msg.err ? 'err' : 'muted'} role="status">{msg.text}</p>}
        </form>
      )}

      <div className="row between nowrap">
        <button className="ghost" aria-label="Mes anterior" onClick={() => setMonth(shift('mes', month, -1))}>‹</button>
        <h2 className="cap" style={{ margin: 0 }}>{per.label}</h2>
        <button className="ghost" aria-label="Mes siguiente" onClick={() => setMonth(shift('mes', month, 1))}>›</button>
      </div>
      <p className="muted small">Gastado en el mes: <b>{mxn(monthSpent)}</b> · {monthTx.length} movimientos</p>

      {monthTx.length === 0 && <p className="muted">Sin movimientos este mes.</p>}
      {[...byDay].map(([day, list]) => {
        const spent = list.filter(t => t.kind === 'gasto').reduce((s, t) => s + Number(t.amount), 0);
        return (
          <section key={day} className="day-group">
            <div className="row between"><small className="muted cap">{dayLong(day)}</small><small className="muted">{spent ? `Gastado ${mxn(spent)}` : ''}</small></div>
            <ul className="list">
              {list.map(t => (
                <li key={t.id} className={p.canEdit ? 'tap' : ''} onClick={() => edit(t)}>
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <b>{t.kind === 'gasto' ? (t.category || 'Sin categoría') : t.kind === 'ahorro' ? 'Ahorro' : 'Ingreso'}</b>
                    <div><small className="muted">{[t.place, t.kind === 'ahorro' && t.goal_id ? p.goals.find(g => g[0] === t.goal_id)?.[1] : null].filter(Boolean).join(' · ')}</small></div>
                  </div>
                  <b className={'amount ' + (t.kind === 'gasto' ? '' : 'pos-text')}>{t.kind === 'gasto' ? '' : '+'}{mxn(t.amount)}</b>
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </>
  );
}
