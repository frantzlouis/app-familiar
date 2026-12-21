import { useMemo, useState } from 'react';
import { todayStr } from '../../lib/creighton';
import { mxn } from '../../lib/money';
import { dayLong, dayShort, days, inRange, lastMonths, period, shift, sumBy, total, type PeriodKind, type Tx } from '../../lib/report';

type Props = { txs: Tx[]; budget: { category: string; amount: number }[] };
const KINDS: [PeriodKind, string][] = [['dia', 'Día'], ['semana', 'Semana'], ['mes', 'Mes']];

// Columnas de una sola serie (gasto por día). Tocar una columna muestra su valor.
function Columns({ data, picked, onPick }: { data: { key: string; label: string; short: string; value: number }[]; picked: string | null; onPick: (k: string | null) => void }) {
  const max = Math.max(1, ...data.map(d => d.value));
  const every = data.length > 10 ? 5 : 1;
  return (
    <div className="cols" role="group" aria-label="Gasto por día">
      <span className="cols-max muted">{mxn(max)}</span>
      {data.map((d, i) => (
        <button type="button" key={d.key} className={'col' + (picked === d.key ? ' on' : '')} title={`${d.label}: ${mxn(d.value)}`}
          aria-label={`${d.label}: ${mxn(d.value)}`} onClick={() => onPick(picked === d.key ? null : d.key)}>
          <span className="col-track"><i className="s1" style={{ height: `${(d.value / max) * 100}%` }} /></span>
          <span className="col-x">{i % every === 0 || i === data.length - 1 ? d.short : ''}</span>
        </button>
      ))}
    </div>
  );
}

// Barras horizontales: una fila por categoría o lugar, con presupuesto opcional
function HBars({ rows, budgets }: { rows: { key: string; value: number }[]; budgets?: Map<string, number> }) {
  const max = Math.max(1, ...rows.map(r => Math.max(r.value, budgets?.get(r.key) ?? 0)));
  return (
    <ul className="hbars">
      {rows.map(r => {
        const b = budgets?.get(r.key);
        const over = b != null && r.value > b;
        return (
          <li key={r.key}>
            <div className="row between nowrap"><span className="hb-name">{r.key}</span><b>{mxn(r.value)}</b></div>
            <div className="hb-track">
              <i className="s1" style={{ width: `${(r.value / max) * 100}%` }} />
              {b != null && <span className="hb-budget" style={{ left: `${(b / max) * 100}%` }} title={`Presupuesto ${mxn(b)}`} />}
            </div>
            {b != null && <small className={over ? 'err' : 'muted'}>{over ? `⚠ ${mxn(r.value - b)} arriba del presupuesto (${mxn(b)})` : `de ${mxn(b)} presupuestados · quedan ${mxn(b - r.value)}`}</small>}
          </li>
        );
      })}
    </ul>
  );
}

export default function Reportes({ txs, budget }: Props) {
  const [kind, setKind] = useState<PeriodKind>('mes');
  const [anchor, setAnchor] = useState(todayStr());
  const [picked, setPicked] = useState<string | null>(null);
  const [pickedMonth, setPickedMonth] = useState<string | null>(null);

  const per = period(kind, anchor);
  const prev = period(kind, shift(kind, anchor, -1));
  const cur = useMemo(() => txs.filter(t => inRange(t, per.from, per.to)), [txs, per.from, per.to]);
  const spent = total(cur, 'gasto');
  const saved = total(cur, 'ahorro');
  const income = total(cur, 'ingreso');
  const prevSpent = total(txs.filter(t => inRange(t, prev.from, prev.to)), 'gasto');
  const change = prevSpent > 0 ? Math.round(((spent - prevSpent) / prevSpent) * 100) : null;
  const dayList = days(per.from, per.to);
  const elapsed = dayList.filter(d => d <= todayStr()).length || 1;

  const byDay = dayList.map(d => ({ key: d, label: dayLong(d), short: kind === 'mes' ? String(Number(d.slice(8))) : dayShort(d).split(' ')[0], value: total(cur.filter(t => t.tx_date === d), 'gasto') }));
  const gastos = cur.filter(t => t.kind === 'gasto');
  const byCat = sumBy(gastos, t => t.category || 'Sin categoría');
  const byPlace = sumBy(gastos.filter(t => t.place), t => t.place!.trim()).slice(0, 6);
  const budgets = kind === 'mes' ? new Map(budget.map(b => [b.category, Number(b.amount)])) : undefined;
  const pickedDay = byDay.find(d => d.key === picked);

  const months = lastMonths(kind === 'mes' ? anchor : todayStr()).map(m => {
    const list = txs.filter(t => inRange(t, m.from, m.to));
    return { ...m, gasto: total(list, 'gasto'), ahorro: total(list, 'ahorro') };
  });
  const mMax = Math.max(1, ...months.map(m => Math.max(m.gasto, m.ahorro)));
  const pm = months.find(m => m.key === pickedMonth);

  const go = (dir: 1 | -1) => { setAnchor(a => shift(kind, a, dir)); setPicked(null); };

  return (
    <div className="viz-root">
      <div className="seg-tabs" role="group" aria-label="Periodo">
        {KINDS.map(([k, l]) => <button type="button" key={k} aria-pressed={kind === k} className={kind === k ? 'on' : ''} onClick={() => { setKind(k); setPicked(null); }}>{l}</button>)}
      </div>
      <div className="row between nowrap" style={{ margin: '10px 0' }}>
        <button className="ghost" aria-label="Periodo anterior" onClick={() => go(-1)}>‹</button>
        <h2 className="cap" style={{ margin: 0, textAlign: 'center' }}>{per.label}</h2>
        <button className="ghost" aria-label="Periodo siguiente" onClick={() => go(1)}>›</button>
      </div>

      <div className="stats">
        <div className="stat"><small>Gastado</small><b>{mxn(spent)}</b>
          {change != null && <small className={change > 0 ? 'err' : 'pos-text'}>{change > 0 ? '▲' : '▼'} {Math.abs(change)}% vs. {kind === 'dia' ? 'ayer' : kind === 'semana' ? 'semana anterior' : 'mes anterior'}</small>}
        </div>
        <div className="stat"><small>Ahorrado</small><b className="pos-text">{mxn(saved)}</b>{income > 0 && <small>Ingresos registrados: {mxn(income)}</small>}</div>
        {kind !== 'dia' && <div className="stat wide"><small>Promedio diario de gasto</small><b>{mxn(spent / elapsed)}</b></div>}
      </div>

      {kind !== 'dia' && (
        <section className="card">
          <h2>Gasto por día</h2>
          <Columns data={byDay} picked={picked} onPick={setPicked} />
          <p className="muted small" role="status">{pickedDay ? <span className="cap-inline">{pickedDay.label}: <b>{mxn(pickedDay.value)}</b></span> : 'Toca una barra para ver el monto de ese día.'}</p>
          <details><summary className="small">Ver como tabla</summary>
            <table className="mini"><tbody>{byDay.filter(d => d.value > 0).map(d => <tr key={d.key}><td className="cap-inline">{d.label}</td><td className="num">{mxn(d.value)}</td></tr>)}</tbody></table>
          </details>
        </section>
      )}

      <section className="card">
        <h2>¿En qué gastamos más?</h2>
        {byCat.length === 0 ? <p className="muted">Sin gastos en este periodo.</p> : <HBars rows={byCat} budgets={budgets} />}
      </section>

      {byPlace.length > 0 && (
        <section className="card">
          <h2>¿Dónde gastamos más?</h2>
          <HBars rows={byPlace} />
        </section>
      )}

      {kind === 'dia' && gastos.length > 0 && (
        <section className="card">
          <h2>Compras del día</h2>
          <ul className="plain-list">{gastos.map(t => <li key={t.id} className="row between nowrap"><span>{t.category || 'Sin categoría'}{t.place ? ` · ${t.place}` : ''}</span><b>{mxn(t.amount)}</b></li>)}</ul>
        </section>
      )}

      <section className="card">
        <h2>Últimos 6 meses</h2>
        <div className="legend"><span><i className="sw-sq s1" />Gastado</span><span><i className="sw-sq s2" />Ahorrado</span></div>
        <div className="cols grouped" role="group" aria-label="Gastado y ahorrado por mes">
          <span className="cols-max muted">{mxn(mMax)}</span>
          {months.map(m => (
            <button type="button" key={m.key} className={'col' + (pickedMonth === m.key ? ' on' : '')} onClick={() => setPickedMonth(pickedMonth === m.key ? null : m.key)}
              aria-label={`${m.label}: gastado ${mxn(m.gasto)}, ahorrado ${mxn(m.ahorro)}`} title={`Gastado ${mxn(m.gasto)} · Ahorrado ${mxn(m.ahorro)}`}>
              <span className="col-track pair"><i className="s1" style={{ height: `${(m.gasto / mMax) * 100}%` }} /><i className="s2" style={{ height: `${(m.ahorro / mMax) * 100}%` }} /></span>
              <span className="col-x cap-inline">{m.label}</span>
            </button>
          ))}
        </div>
        <p className="muted small" role="status">{pm ? <><span className="cap-inline">{pm.label}</span>: gastado <b>{mxn(pm.gasto)}</b> · ahorrado <b>{mxn(pm.ahorro)}</b></> : 'Toca un mes para ver sus montos.'}</p>
      </section>
    </div>
  );
}
