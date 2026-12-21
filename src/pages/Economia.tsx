import { useCallback, useEffect, useMemo, useState } from 'react';
import { useParams } from 'react-router-dom';
import Gastos from './economia/Gastos';
import Reportes from './economia/Reportes';
import type { Tx } from '../lib/report';
import { addDays } from '../lib/creighton';
import { supabase } from '../lib/supabase';
import { useSession } from '../lib/session';
import type { Person } from '../lib/types';
import Crud, { type Field } from '../components/Crud';
import { FREQ_FACTOR, monthLabel, monthsUntil, mxn, num, simulate, type Strategy } from '../lib/money';
import { daysInMonth, ymd } from '../lib/calendar';
import { todayStr } from '../lib/creighton';

type Row = { id: string } & Record<string, any>;
type Tab = 'resumen' | 'gastos' | 'reportes' | 'ingresos' | 'deudas' | 'metas' | 'cuentas' | 'presupuesto';
const TABS: [Tab, string][] = [['resumen', 'Resumen'], ['gastos', 'Gastos'], ['reportes', 'Reportes'], ['ingresos', 'Ingresos'], ['deudas', 'Deudas'], ['metas', 'Metas'], ['cuentas', 'Cuentas'], ['presupuesto', 'Presupuesto']];

const ACCOUNT_KINDS: [string, string][] = [['debito', 'Débito'], ['ahorro', 'Ahorro'], ['inversion', 'Inversión'], ['credito', 'Crédito'], ['efectivo', 'Efectivo'], ['otro', 'Otro']];
const INCOME_KINDS: [string, string][] = [['nomina', 'Nómina'], ['extra', 'Dinero extra'], ['otro', 'Otro']];
const FREQS: [string, string][] = [['quincenal', 'Quincenal'], ['mensual', 'Mensual'], ['catorcenal', 'Catorcenal'], ['semanal', 'Semanal'], ['unico', 'Una sola vez']];
const DEBT_KINDS: [string, string][] = [['tarjeta', 'Tarjeta de crédito'], ['nomina', 'Crédito de nómina'], ['personal', 'Préstamo personal / particular'], ['auto', 'Crédito de auto'], ['hipoteca', 'Hipoteca'], ['otro', 'Otro']];
const GOAL_CATS: [string, string][] = [['auto', 'Auto'], ['casa', 'Casa'], ['ropa', 'Ropa'], ['hogar', 'Materiales para la casa'], ['oficina', 'Oficina en casa'], ['vacaciones', 'Vacaciones'], ['otro', 'Otro']];
const PRIORITIES: [string, string][] = [['1', 'Alta'], ['2', 'Media'], ['3', 'Baja']];
const BUDGET_CATS = ['Súper y comida', 'Renta o hipoteca', 'Luz', 'Agua', 'Gas', 'Internet y celular', 'Gasolina y transporte', 'Escuela', 'Salud y medicinas', 'Bebé (pañales, fórmula)', 'Ropa', 'Entretenimiento', 'Seguros', 'Imprevistos'];
const label = (opts: [string, string][], v: any) => opts.find(o => o[0] === String(v))?.[1] ?? '';

export default function Economia() {
  const { membership } = useSession();
  const fid = membership!.family_id;
  const canEdit = !!membership?.is_manager;
  const params = useParams();
  const [tab, setTab] = useState<Tab>(TABS.some(t => t[0] === params.tab) ? params.tab as Tab : 'resumen');
  const [txs, setTxs] = useState<Tx[]>([]);
  const [d, setD] = useState<{ accounts: Row[]; incomes: Row[]; debts: Row[]; goals: Row[]; budget: Row[]; people: Person[] }>(
    { accounts: [], incomes: [], debts: [], goals: [], budget: [], people: [] });
  const [err, setErr] = useState('');
  const [strategy, setStrategy] = useState<Strategy>('avalancha');
  const [extra, setExtra] = useState('');

  const load = useCallback(async () => {
    const q = (t: string, o: string) => supabase.from(t).select('*').order(o);
    const since = addDays(todayStr(), -400);
    const [a, i, de, g, b, p, t] = await Promise.all([q('fin_accounts', 'name'), q('fin_incomes', 'name'), q('fin_debts', 'name'), q('fin_goals', 'priority'), q('fin_budget', 'category'), q('people', 'full_name'),
      supabase.from('fin_transactions').select('*').gte('tx_date', since).order('tx_date', { ascending: false }).order('created_at', { ascending: false })]);
    const e = [a, i, de, g, b, p, t].find(r => r.error)?.error;
    if (e) { setErr(e.message); return; }
    setErr('');
    setTxs(t.data as Tx[]);
    setD({ accounts: a.data as Row[], incomes: i.data as Row[], debts: de.data as Row[], goals: g.data as Row[], budget: b.data as Row[], people: p.data as Person[] });
  }, []);
  useEffect(() => { load(); }, [load]);

  const personOpts: [string, string][] = d.people.filter(p => p.circle === 'nuclear').map(p => [p.id, p.nickname || p.full_name]);
  const accountOpts: [string, string][] = d.accounts.map(a => [a.id, a.last4 ? `${a.name} ••${a.last4}` : a.name]);
  const nameOf = (opts: [string, string][], id: any) => (id ? label(opts, id) : '');

  // ---------- Resumen ----------
  const s = useMemo(() => {
    const month = todayStr().slice(0, 7);
    const income = d.incomes.reduce((t, r) => t + num(r.amount) * (FREQ_FACTOR[r.frequency] ?? 0), 0);
    const extrasMonth = d.incomes.filter(r => r.frequency === 'unico' && (r.income_date || '').startsWith(month)).reduce((t, r) => t + num(r.amount), 0);
    const debtPay = d.debts.reduce((t, r) => t + num(r.payment), 0);
    const debtTotal = d.debts.reduce((t, r) => t + num(r.balance), 0);
    const budget = d.budget.reduce((t, r) => t + num(r.amount), 0);
    const goalsMonthly = d.goals.reduce((t, r) => {
      const left = Math.max(0, num(r.target) - num(r.saved));
      return t + (r.target_date && left > 0 ? left / monthsUntil(r.target_date) : 0);
    }, 0);
    return { income, extrasMonth, debtPay, debtTotal, budget, goalsMonthly, free: income - debtPay - budget - goalsMonthly };
  }, [d]);

  const plan = useMemo(() => simulate(d.debts.map(r => ({ id: r.id, name: r.name, balance: num(r.balance), annual_rate: r.annual_rate, payment: r.payment })), strategy, num(extra)), [d.debts, strategy, extra]);
  const planBase = useMemo(() => simulate(d.debts.map(r => ({ id: r.id, name: r.name, balance: num(r.balance), annual_rate: r.annual_rate, payment: r.payment })), strategy, 0), [d.debts, strategy]);

  // ---------- Deuda → recordatorio mensual en el Calendario ----------
  async function syncDebtEvent(r: Row) {
    if (!r.pay_day) {
      if (r.event_id) { await supabase.from('events').delete().eq('id', r.event_id); await supabase.from('fin_debts').update({ event_id: null }).eq('id', r.id); }
      return;
    }
    const t = todayStr();
    let [y, m] = t.split('-').map(Number);
    let date = ymd(y, m, Math.min(r.pay_day, daysInMonth(y, m)));
    if (date < t) { m === 12 ? (y++, m = 1) : m++; date = ymd(y, m, Math.min(r.pay_day, daysInMonth(y, m))); }
    const ev = {
      family_id: fid, title: `Pago: ${r.name}`, kind: 'pago', start_date: date, all_day: true, repeat: 'monthly',
      reminders: [1440], notes: r.payment ? `Pago mensual o mínimo: ${mxn(r.payment)}` : null
    };
    if (r.event_id) {
      const { error } = await supabase.from('events').update(ev).eq('id', r.event_id);
      if (!error) return;
    }
    const { data, error } = await supabase.from('events').insert(ev).select('id').single();
    if (error) throw error;
    await supabase.from('fin_debts').update({ event_id: (data as { id: string }).id }).eq('id', r.id);
  }

  const common = { familyId: fid, canEdit, reload: load };

  const accountFields: Field[] = [
    { key: 'name', label: 'Alias', type: 'text', required: true, placeholder: 'Ahorro casa, Gasto diario…' },
    { key: 'bank', label: 'Banco', type: 'text', list: ['BBVA', 'Banorte', 'Santander', 'Banamex', 'HSBC', 'Scotiabank', 'Banco Azteca', 'Nu', 'Mercado Pago', 'Hey Banco', 'Cetes Directo'] },
    { key: 'kind', label: 'Tipo', type: 'select', options: ACCOUNT_KINDS, required: true },
    { key: 'last4', label: 'Últimos 4 dígitos', type: 'last4', placeholder: '1234', help: 'Solo los últimos 4. Nunca guardes el número completo, la CLABE ni contraseñas.' },
    { key: 'purpose', label: 'Para qué se usa', type: 'text', list: ['Ahorro', 'Gasto diario', 'Pago de tarjetas', 'Pago del auto', 'Nómina', 'Vacaciones', 'Emergencias'] },
    { key: 'balance', label: 'Saldo aproximado (opcional)', type: 'money' },
    { key: 'person_id', label: 'Titular', type: 'select', options: personOpts },
    { key: 'notes', label: 'Notas', type: 'textarea' }
  ];
  const incomeFields: Field[] = [
    { key: 'name', label: 'Concepto', type: 'text', required: true, placeholder: 'Nómina, Venta, Bono…' },
    { key: 'kind', label: 'Tipo', type: 'select', options: INCOME_KINDS, required: true },
    { key: 'amount', label: 'Monto por pago', type: 'money', required: true },
    { key: 'frequency', label: 'Cada cuánto', type: 'select', options: FREQS, required: true },
    { key: 'income_date', label: 'Fecha', type: 'date', showIf: x => x.frequency === 'unico' },
    { key: 'person_id', label: 'De quién', type: 'select', options: personOpts },
    { key: 'account_id', label: 'Llega a la cuenta', type: 'select', options: accountOpts },
    { key: 'notes', label: 'Notas', type: 'textarea' }
  ];
  const debtFields: Field[] = [
    { key: 'name', label: 'Nombre', type: 'text', required: true, placeholder: 'Tarjeta Oro, Crédito de nómina…' },
    { key: 'kind', label: 'Tipo', type: 'select', options: DEBT_KINDS, required: true },
    { key: 'lender', label: 'Banco o persona', type: 'text' },
    { key: 'balance', label: 'Saldo actual', type: 'money', required: true },
    { key: 'annual_rate', label: 'Tasa de interés anual (%)', type: 'percent', help: 'Viene en tu estado de cuenta (tasa ordinaria anual). Si no tiene intereses, pon 0.' },
    { key: 'payment', label: 'Pago mensual o mínimo', type: 'money' },
    { key: 'cut_day', label: 'Día de corte', type: 'day' },
    { key: 'pay_day', label: 'Día límite de pago', type: 'day', help: 'Se agrega al Calendario con aviso un día antes.' },
    { key: 'account_id', label: 'Se paga desde', type: 'select', options: accountOpts },
    { key: 'person_id', label: 'Titular', type: 'select', options: personOpts },
    { key: 'notes', label: 'Notas', type: 'textarea' }
  ];
  const goalFields: Field[] = [
    { key: 'name', label: 'Meta', type: 'text', required: true, placeholder: 'Enganche del auto, Vacaciones de verano…' },
    { key: 'category', label: 'Categoría', type: 'select', options: GOAL_CATS, required: true },
    { key: 'target', label: 'Cuánto necesitan', type: 'money', required: true },
    { key: 'saved', label: 'Cuánto llevan ahorrado', type: 'money' },
    { key: 'target_date', label: 'Para cuándo', type: 'date' },
    { key: 'priority', label: 'Prioridad', type: 'select', options: PRIORITIES, required: true, numeric: true },
    { key: 'account_id', label: 'Se ahorra en', type: 'select', options: accountOpts },
    { key: 'notes', label: 'Notas', type: 'textarea' }
  ];
  const budgetFields: Field[] = [
    { key: 'category', label: 'Categoría', type: 'text', required: true, list: BUDGET_CATS },
    { key: 'amount', label: 'Monto al mes', type: 'money', required: true },
    { key: 'notes', label: 'Notas', type: 'textarea' }
  ];

  return (
    <>
      <h1>Economía</h1>
      <nav className="tabs scroll-tabs" aria-label="Secciones">
        {TABS.map(([k, l]) => <button key={k} className={tab === k ? 'active' : ''} onClick={() => setTab(k)}>{l}</button>)}
      </nav>
      {err && <p className="err">{err}</p>}

      {tab === 'resumen' && (
        <>
          <div className="stats">
            <div className="stat"><small>Ingreso al mes</small><b>{mxn(s.income)}</b></div>
            <div className="stat"><small>Pagos de deudas</small><b>{mxn(s.debtPay)}</b></div>
            <div className="stat"><small>Presupuesto</small><b>{mxn(s.budget)}</b></div>
            <div className="stat"><small>Para metas</small><b>{mxn(s.goalsMonthly)}</b></div>
            <div className={'stat wide ' + (s.free < 0 ? 'neg' : 'pos')}><small>Queda libre al mes</small><b>{mxn(s.free)}</b>
              <small>{s.free < 0 ? 'Lo planeado supera el ingreso.' : 'Ingreso menos deudas, presupuesto y metas.'}</small></div>
          </div>
          {s.extrasMonth > 0 && <p className="muted small">Además, este mes entraron {mxn(s.extrasMonth)} de dinero extra.</p>}

          <section className="card stack">
            <h2>Plan para salir de deudas</h2>
            {d.debts.length === 0 ? <p className="muted">Agrega sus deudas en la pestaña Deudas para ver el plan.</p> : (
              <>
                <p className="muted small">Deuda total: <b>{mxn(s.debtTotal)}</b>. Es una estimación con los saldos, tasas y pagos que capturaron.</p>
                <fieldset className="seg"><legend>Estrategia</legend>
                  <label><input type="radio" name="st" checked={strategy === 'avalancha'} onChange={() => setStrategy('avalancha')} /> Primero la tasa más alta (pagan menos intereses)</label>
                  <label><input type="radio" name="st" checked={strategy === 'bola'} onChange={() => setStrategy('bola')} /> Primero el saldo más chico (se liberan pagos antes)</label>
                </fieldset>
                <label>Dinero extra al mes para deudas<input type="number" inputMode="decimal" min="0" value={extra} onChange={e => setExtra(e.target.value)} placeholder="0" /></label>
                {plan.underwater.length > 0 && <p className="err small">Con su pago actual, {plan.underwater.join(', ')} no alcanza a cubrir ni los intereses: el saldo no baja. Revisen el pago mínimo.</p>}
                {plan.stuck ? <p className="err">Con estos pagos las deudas no terminan de pagarse. Aumenten los pagos o el dinero extra.</p> : (
                  <>
                    <ol className="plan">
                      {plan.rows.map(r => <li key={r.id}><b>{r.name}</b><small className="muted">Liquidada en {r.month} {r.month === 1 ? 'mes' : 'meses'} ({monthLabel(r.month ?? 0)}) · intereses {mxn(r.interest)}</small></li>)}
                    </ol>
                    <p>Libres de deudas en <b>{plan.months} meses</b> ({monthLabel(plan.months)}), pagando <b>{mxn(plan.totalInterest)}</b> de intereses.</p>
                    {num(extra) > 0 && !planBase.stuck && <p className="muted small">Sin el dinero extra: {planBase.months} meses y {mxn(planBase.totalInterest)} de intereses. Se ahorran {mxn(planBase.totalInterest - plan.totalInterest)}.</p>}
                  </>
                )}
              </>
            )}
          </section>

          {d.goals.length > 0 && (
            <section className="card">
              <h2>Metas</h2>
              <ul className="plain-list">
                {d.goals.map(g => {
                  const pct = Math.min(100, Math.round(num(g.saved) / Math.max(1, num(g.target)) * 100));
                  return <li key={g.id}><div className="row between"><b>{g.name}</b><small className="muted">{pct}%</small></div>
                    <div className="bar"><i style={{ width: pct + '%' }} /></div></li>;
                })}
              </ul>
            </section>
          )}
          <p className="muted small">Esta pantalla organiza sus números; no es asesoría financiera.</p>
        </>
      )}

      {tab === 'gastos' && <Gastos familyId={fid} canEdit={canEdit} txs={txs} reload={load} autoFocus={params.tab === 'gastos'}
        categories={[...new Set([...d.budget.map(b => b.category), ...BUDGET_CATS])]}
        accounts={accountOpts} goals={d.goals.map(g => [g.id, g.name])} people={personOpts} />}

      {tab === 'reportes' && <Reportes txs={txs} budget={d.budget.map(b => ({ category: b.category, amount: num(b.amount) }))} />}

      {tab === 'ingresos' && <Crud {...common} table="fin_incomes" rows={d.incomes} fields={incomeFields} addLabel="+ Ingreso"
        defaults={{ kind: 'nomina', frequency: 'quincenal' }} empty="Agreguen su nómina y cualquier dinero extra."
        summary={r => ({ title: r.name, sub: [label(FREQS, r.frequency), r.frequency === 'unico' ? r.income_date : null, nameOf(personOpts, r.person_id), nameOf(accountOpts, r.account_id)].filter(Boolean).join(' · '), right: mxn(r.amount) })} />}

      {tab === 'deudas' && <Crud {...common} table="fin_debts" rows={d.debts} fields={debtFields} addLabel="+ Deuda"
        defaults={{ kind: 'tarjeta' }} empty="Agreguen tarjetas, créditos de nómina y préstamos."
        onSaved={syncDebtEvent} onDeleted={async r => { if (r.event_id) await supabase.from('events').delete().eq('id', r.event_id); }}
        summary={r => ({ title: r.name, sub: [label(DEBT_KINDS, r.kind), r.annual_rate != null ? `${r.annual_rate}% anual` : null, r.payment ? `${mxn(r.payment)}/mes` : null, r.pay_day ? `paga el día ${r.pay_day}` : null].filter(Boolean).join(' · '), right: mxn(r.balance) })} />}

      {tab === 'metas' && <Crud {...common} table="fin_goals" rows={d.goals} fields={goalFields} addLabel="+ Meta"
        defaults={{ category: 'vacaciones', priority: '2' }} empty="Agreguen lo que quieren comprar o ahorrar: auto, casa, vacaciones…"
        summary={r => {
          const left = Math.max(0, num(r.target) - num(r.saved));
          return { title: r.name, sub: [label(GOAL_CATS, r.category), `Prioridad ${label(PRIORITIES, r.priority).toLowerCase()}`, `${mxn(r.saved)} de ${mxn(r.target)}`, r.target_date && left > 0 ? `${mxn(left / monthsUntil(r.target_date))}/mes hasta ${r.target_date}` : null].filter(Boolean).join(' · ') };
        }}
        extra={r => { const pct = Math.min(100, Math.round(num(r.saved) / Math.max(1, num(r.target)) * 100)); return <div className="bar"><i style={{ width: pct + '%' }} /></div>; }} />}

      {tab === 'cuentas' && <Crud {...common} table="fin_accounts" rows={d.accounts} fields={accountFields} addLabel="+ Cuenta"
        defaults={{ kind: 'debito' }} empty="Agreguen sus cuentas y para qué usan cada una."
        summary={r => ({ title: r.name, sub: [r.bank, label(ACCOUNT_KINDS, r.kind), r.last4 ? `••${r.last4}` : null, r.purpose, nameOf(personOpts, r.person_id)].filter(Boolean).join(' · '), right: r.balance != null ? mxn(r.balance) : undefined })} />}

      {tab === 'presupuesto' && <Crud {...common} table="fin_budget" rows={d.budget} fields={budgetFields} addLabel="+ Categoría"
        empty="Agreguen cuánto planean gastar al mes en cada categoría."
        intro={d.budget.length > 0 ? <p className="muted">Total planeado al mes: <b>{mxn(s.budget)}</b></p> : null}
        summary={r => ({ title: r.category, sub: r.notes || undefined, right: mxn(r.amount) })} />}
    </>
  );
}
