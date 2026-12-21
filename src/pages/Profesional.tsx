import { useCallback, useEffect, useMemo, useState } from 'react';
import { supabase } from '../lib/supabase';
import { useSession } from '../lib/session';
import type { Person } from '../lib/types';
import Crud, { type Field } from '../components/Crud';
import { deleteLinkedEvent, syncEvent } from '../lib/eventSync';
import { diffDays, fmtShort, todayStr } from '../lib/creighton';
import { letter, parsePlan, parseQuestions, sameSet, shuffle, type Question } from '../lib/pro';

type Goal = { id: string; person_id: string | null; title: string; kind: string; provider: string | null; target_date: string | null; status: string; pass_score: number; cost: number | null; link: string | null; notes: string | null; event_id: string | null };
type PlanItem = { id: string; goal_id: string; title: string; due_date: string | null; hours: number | null; resource: string | null; done: boolean; sort: number };
type Q = Question & { id: string; goal_id: string };
type Attempt = { id: string; goal_id: string; total: number; correct: number; score: number; minutes: number | null; details: Record<string, { ok: number; total: number }> | null; created_at: string };
type Msg = { text: string; err?: boolean } | null;

const KINDS: [string, string][] = [['certificacion', 'Certificación'], ['idioma', 'Idioma'], ['programacion', 'Lenguaje de programación'], ['curso', 'Curso'], ['examen', 'Examen'], ['otro', 'Otro']];
const STATUS: [string, string][] = [['pendiente', 'Pendiente'], ['en_curso', 'En curso'], ['logrado', 'Logrado ✓'], ['pausado', 'Pausado']];
const label = (o: [string, string][], v: string) => o.find(x => x[0] === v)?.[1] ?? v;

export default function Profesional() {
  const { membership } = useSession();
  const fid = membership!.family_id;
  const canEdit = !!membership?.is_manager;
  const [goals, setGoals] = useState<Goal[]>([]);
  const [plan, setPlan] = useState<PlanItem[]>([]);
  const [qs, setQs] = useState<Q[]>([]);
  const [attempts, setAttempts] = useState<Attempt[]>([]);
  const [people, setPeople] = useState<Person[]>([]);
  const [who, setWho] = useState('');
  const [openId, setOpenId] = useState<string | null>(null);
  const [msg, setMsg] = useState<Msg>(null);

  const load = useCallback(async () => {
    const [g, p, q, a, pe] = await Promise.all([
      supabase.from('pro_goals').select('*').order('target_date', { nullsFirst: false }),
      supabase.from('pro_plan_items').select('*').order('sort').order('due_date', { nullsFirst: false }),
      supabase.from('pro_questions').select('*').order('created_at'),
      supabase.from('pro_attempts').select('*').order('created_at'),
      supabase.from('people').select('*').order('full_name')
    ]);
    const e = [g, p, q, a, pe].find(x => x.error)?.error;
    if (e) { setMsg({ text: e.message, err: true }); return; }
    setGoals(g.data as Goal[]); setPlan(p.data as PlanItem[]); setQs(q.data as Q[]); setAttempts(a.data as Attempt[]); setPeople(pe.data as Person[]);
  }, []);
  useEffect(() => { load(); }, [load]);

  const personOpts: [string, string][] = people.filter(p => p.circle === 'nuclear').map(p => [p.id, p.nickname || p.full_name]);
  const nameOf = (id: string | null) => (id ? personOpts.find(o => o[0] === id)?.[1] ?? '' : '');
  const progress = (gid: string) => { const it = plan.filter(p => p.goal_id === gid); return it.length ? Math.round(it.filter(p => p.done).length / it.length * 100) : null; };
  const best = (gid: string) => { const at = attempts.filter(a => a.goal_id === gid); return at.length ? Math.max(...at.map(a => Number(a.score))) : null; };
  const open = goals.find(g => g.id === openId);

  const fields: Field[] = [
    { key: 'title', label: 'Reto', type: 'text', required: true, placeholder: 'Certificación Azure Data Engineer, Inglés B2, Python…' },
    { key: 'person_id', label: 'De quién', type: 'select', options: personOpts },
    { key: 'kind', label: 'Tipo', type: 'select', options: KINDS, required: true },
    { key: 'provider', label: 'Institución o plataforma', type: 'text' },
    { key: 'target_date', label: 'Fecha del examen o meta', type: 'date', help: 'Se agrega al Calendario con aviso un mes, una semana y un día antes.' },
    { key: 'status', label: 'Estado', type: 'select', options: STATUS, required: true },
    { key: 'pass_score', label: 'Calificación para aprobar (%)', type: 'number' },
    { key: 'cost', label: 'Costo', type: 'money' },
    { key: 'link', label: 'Enlace', type: 'text' },
    { key: 'notes', label: 'Notas', type: 'textarea' }
  ];

  if (open) return <GoalDetail {...{ fid, canEdit, goal: open, plan: plan.filter(p => p.goal_id === open.id), qs: qs.filter(q => q.goal_id === open.id), attempts: attempts.filter(a => a.goal_id === open.id), reload: load, close: () => setOpenId(null), owner: nameOf(open.person_id) }} />;

  const mine = goals.filter(g => !who || g.person_id === who);
  return (
    <>
      <h1>Profesional</h1>
      {personOpts.length > 0 && (
        <div className="chips" role="group" aria-label="Perfil" style={{ marginBottom: 12 }}>
          <button type="button" aria-pressed={!who} className={'chip pill' + (!who ? ' on' : '')} onClick={() => setWho('')}>Todos</button>
          {personOpts.map(([id, n]) => <button type="button" key={id} aria-pressed={who === id} className={'chip pill' + (who === id ? ' on' : '')} onClick={() => setWho(id)}>{n}</button>)}
        </div>
      )}
      {msg && <p className={msg.err ? 'err' : 'muted'}>{msg.text}</p>}
      <Crud table="pro_goals" familyId={fid} canEdit={canEdit} reload={load} rows={mine as any} fields={fields} addLabel="+ Reto"
        defaults={{ person_id: who, kind: 'certificacion', status: 'pendiente', pass_score: 70 }}
        empty="Agreguen sus retos: certificaciones, idiomas, lenguajes de programación, cursos o exámenes."
        onSaved={async r => {
          await syncEvent('pro_goals', r, fid, r.target_date && r.status !== 'logrado' ? {
            title: `Examen: ${r.title}${nameOf(r.person_id) ? ` (${nameOf(r.person_id)})` : ''}`, kind: 'otro', start_date: r.target_date, all_day: true, reminders: [43200, 10080, 1440]
          } : null);
        }}
        onDeleted={r => deleteLinkedEvent(r)}
        summary={r => {
          const days = r.target_date ? diffDays(todayStr(), r.target_date) : null;
          return { title: r.title, sub: [nameOf(r.person_id), label(KINDS, r.kind), label(STATUS, r.status), r.target_date ? `${fmtShort(r.target_date)}${days != null && days >= 0 ? ` (faltan ${days} días)` : ''}` : null].filter(Boolean).join(' · ') };
        }}
        extra={r => {
          const p = progress(r.id); const b = best(r.id);
          return (
            <div onClick={e => e.stopPropagation()}>
              {p != null && <><small className="muted">Plan: {p}%</small><div className="bar"><i style={{ width: p + '%' }} /></div></>}
              <div className="row" style={{ marginTop: 8 }}>
                <button type="button" className="small" onClick={() => setOpenId(r.id)}>Abrir</button>
                {b != null && <small className={b >= r.pass_score ? 'pos-text' : 'err'}>Mejor simulacro: {b}%</small>}
              </div>
            </div>
          );
        }} />
    </>
  );
}

// ------------------------------------------------------------ Detalle de un reto
function GoalDetail({ fid, canEdit, goal, plan, qs, attempts, reload, close, owner }: {
  fid: string; canEdit: boolean; goal: Goal; plan: PlanItem[]; qs: Q[]; attempts: Attempt[]; reload: () => void; close: () => void; owner: string;
}) {
  const [tab, setTab] = useState<'plan' | 'preguntas' | 'simulacro' | 'historial'>('plan');
  const [msg, setMsg] = useState<Msg>(null);
  const done = plan.filter(p => p.done).length;
  const hours = plan.reduce((s, p) => s + Number(p.hours ?? 0), 0);
  const hoursDone = plan.filter(p => p.done).reduce((s, p) => s + Number(p.hours ?? 0), 0);
  const days = goal.target_date ? diffDays(todayStr(), goal.target_date) : null;

  return (
    <>
      <button className="link-btn" onClick={close}>‹ Todos los retos</button>
      <h1 style={{ marginBottom: 0 }}>{goal.title}</h1>
      <p className="muted" style={{ marginTop: 4 }}>{[owner, goal.provider, goal.target_date ? `Examen ${fmtShort(goal.target_date)}${days != null && days >= 0 ? ` · faltan ${days} días` : ''}` : null].filter(Boolean).join(' · ')}</p>
      {goal.link && <p className="small"><a href={goal.link} target="_blank" rel="noreferrer">{goal.link}</a></p>}
      <div className="stats">
        <div className="stat"><small>Plan</small><b>{plan.length ? `${done}/${plan.length}` : '—'}</b>{hours > 0 && <small>{hoursDone} de {hours} h</small>}</div>
        <div className="stat"><small>Mejor simulacro</small><b className={attempts.length && Math.max(...attempts.map(a => Number(a.score))) >= goal.pass_score ? 'pos-text' : ''}>{attempts.length ? `${Math.max(...attempts.map(a => Number(a.score)))}%` : '—'}</b><small>Para aprobar: {goal.pass_score}%</small></div>
      </div>
      <nav className="tabs scroll-tabs" aria-label="Secciones">
        {([['plan', 'Plan'], ['preguntas', `Preguntas (${qs.length})`], ['simulacro', 'Simulacro'], ['historial', 'Historial']] as const).map(([k, l]) =>
          <button key={k} className={tab === k ? 'active' : ''} onClick={() => { setTab(k); setMsg(null); }}>{l}</button>)}
      </nav>
      {msg && <p className={msg.err ? 'err' : 'muted'} role="status">{msg.text}</p>}
      {tab === 'plan' && <PlanTab {...{ fid, canEdit, goal, plan, reload, setMsg }} />}
      {tab === 'preguntas' && <QuestionsTab {...{ fid, canEdit, goal, qs, reload, setMsg }} />}
      {tab === 'simulacro' && <Simulacro {...{ fid, canEdit, goal, qs, reload, setMsg }} />}
      {tab === 'historial' && <History {...{ attempts, pass: goal.pass_score }} />}
    </>
  );
}

function PlanTab({ fid, canEdit, goal, plan, reload, setMsg }: { fid: string; canEdit: boolean; goal: Goal; plan: PlanItem[]; reload: () => void; setMsg: (m: Msg) => void }) {
  const [paste, setPaste] = useState('');
  const [showPaste, setShowPaste] = useState(false);
  const toggle = async (p: PlanItem) => { if (!canEdit) return; await supabase.from('pro_plan_items').update({ done: !p.done }).eq('id', p.id); reload(); };
  async function importPlan() {
    const lines = parsePlan(paste);
    if (!lines.length) return;
    const start = plan.length;
    const { error } = await supabase.from('pro_plan_items').insert(lines.map((l, i) => ({ ...l, family_id: fid, goal_id: goal.id, sort: start + i })));
    if (error) { setMsg({ text: error.message, err: true }); return; }
    setPaste(''); setShowPaste(false); setMsg({ text: `Se agregaron ${lines.length} temas al plan ✓` }); reload();
  }
  return (
    <>
      {canEdit && !showPaste && <button className="ghost" style={{ marginBottom: 10 }} onClick={() => setShowPaste(true)}>Pegar o cargar plan completo</button>}
      {showPaste && (
        <div className="card stack">
          <label>Un tema por renglón
            <textarea rows={8} value={paste} onChange={e => setPaste(e.target.value)} placeholder={'2027-01-10 | Fundamentos de Spark | 4\n2027-01-17 | Delta Lake | 3 | https://…\nRepaso general'} />
            <small className="muted">Opcional: fecha | tema | horas | enlace. Sin fecha, solo escribe el tema.</small>
          </label>
          <div className="row"><button onClick={importPlan}>Agregar {parsePlan(paste).length || ''} temas</button><button className="ghost" onClick={() => setShowPaste(false)}>Cancelar</button></div>
        </div>
      )}
      <Crud table="pro_plan_items" familyId={fid} canEdit={canEdit} reload={reload} rows={plan as any} addLabel="+ Tema"
        defaults={{ goal_id: goal.id, sort: plan.length }} empty="Agreguen los temas que van a estudiar, uno por uno o pegando la lista completa."
        fields={[{ key: 'goal_id', label: 'Reto', type: 'select', options: [[goal.id, goal.title]], required: true },
          { key: 'title', label: 'Tema', type: 'text', required: true }, { key: 'due_date', label: 'Fecha', type: 'date' },
          { key: 'hours', label: 'Horas', type: 'number' }, { key: 'resource', label: 'Recurso (enlace o libro)', type: 'text' },
          { key: 'done', label: 'Ya lo estudié', type: 'checkbox' }, { key: 'sort', label: 'Orden', type: 'number' }]}
        summary={r => ({ title: (r.done ? '✓ ' : '') + r.title, sub: [r.due_date ? fmtShort(r.due_date) : null, r.hours ? `${r.hours} h` : null, r.resource].filter(Boolean).join(' · ') })}
        extra={r => canEdit ? <button type="button" className={'done-btn' + (r.done ? ' is-done' : '')} style={{ marginTop: 6 }} onClick={e => { e.stopPropagation(); toggle(r as PlanItem); }}>{r.done ? '✓ Estudiado' : 'Marcar estudiado'}</button> : null} />
    </>
  );
}

function QuestionsTab({ fid, canEdit, goal, qs, reload, setMsg }: { fid: string; canEdit: boolean; goal: Goal; qs: Q[]; reload: () => void; setMsg: (m: Msg) => void }) {
  const [paste, setPaste] = useState('');
  const [confirmAll, setConfirmAll] = useState(false);
  const parsed = useMemo(() => (paste.trim() ? parseQuestions(paste) : { ok: [], errors: [] }), [paste]);
  async function importQs() {
    if (!parsed.ok.length) return;
    const { error } = await supabase.from('pro_questions').insert(parsed.ok.map(q => ({ ...q, family_id: fid, goal_id: goal.id })));
    if (error) { setMsg({ text: error.message, err: true }); return; }
    setPaste(''); setMsg({ text: `Se agregaron ${parsed.ok.length} preguntas ✓` }); reload();
  }
  const del = async (id: string) => { await supabase.from('pro_questions').delete().eq('id', id); reload(); };
  const delAll = async () => { if (!confirmAll) { setConfirmAll(true); return; } await supabase.from('pro_questions').delete().eq('goal_id', goal.id); setConfirmAll(false); reload(); };
  return (
    <>
      {canEdit && (
        <div className="card stack">
          <label>Pegar preguntas
            <textarea rows={9} value={paste} onChange={e => setPaste(e.target.value)} placeholder={'P: ¿Qué formato usa Delta Lake para guardar datos?\na) CSV\n*b) Parquet\nc) JSON\nE: Delta guarda archivos Parquet más un registro de transacciones.\nT: Delta Lake\n\nP: Siguiente pregunta…'} />
            <small className="muted">Una línea en blanco entre preguntas. Marca la correcta con * (o escribe "R: b"). E: explicación y T: tema son opcionales. También acepta JSON.</small>
          </label>
          {paste.trim() && <small className={parsed.errors.length ? 'err' : 'muted'}>{parsed.ok.length} preguntas listas{parsed.errors.length ? ` · ${parsed.errors.slice(0, 3).join(' · ')}` : ''}</small>}
          <button disabled={!parsed.ok.length} onClick={importQs}>Agregar {parsed.ok.length || ''} preguntas</button>
        </div>
      )}
      <p className="muted small">¿No tienen preguntas? Pídanme un banco para su examen en este formato y solo lo pegan aquí.</p>
      <ul className="list">
        {qs.map((q, i) => (
          <li key={q.id}>
            <div style={{ flex: 1, minWidth: 0 }}>
              <b>{i + 1}. {q.question}</b>
              <ol type="a" className="opts">{q.options.map((o, k) => <li key={k} className={q.correct.includes(k) ? 'pos-text' : ''}>{o}{q.correct.includes(k) ? ' ✓' : ''}</li>)}</ol>
              {q.topic && <small className="muted">Tema: {q.topic}</small>}
            </div>
            {canEdit && <button className="x" aria-label="Borrar pregunta" onClick={() => del(q.id)}>×</button>}
          </li>
        ))}
      </ul>
      {canEdit && qs.length > 0 && <button className={confirmAll ? 'danger' : 'ghost'} style={{ width: '100%', marginTop: 12 }} onClick={delAll}>{confirmAll ? `¿Borrar las ${qs.length} preguntas?` : 'Borrar todas las preguntas'}</button>}
    </>
  );
}

function Simulacro({ fid, canEdit, goal, qs, reload, setMsg }: { fid: string; canEdit: boolean; goal: Goal; qs: Q[]; reload: () => void; setMsg: (m: Msg) => void }) {
  const [n, setN] = useState(Math.min(20, qs.length));
  const [exam, setExam] = useState<Q[] | null>(null);
  const [answers, setAnswers] = useState<Record<string, number[]>>({});
  const [i, setI] = useState(0);
  const [done, setDone] = useState(false);
  const [start, setStart] = useState(0);

  if (qs.length < 2) return <p className="muted">Agreguen al menos 2 preguntas en la pestaña Preguntas para hacer un simulacro.</p>;

  function begin() {
    setExam(shuffle(qs).slice(0, n).map(q => {
      const order = shuffle(q.options.map((_, k) => k));
      return { ...q, options: order.map(k => q.options[k]), correct: q.correct.map(c => order.indexOf(c)) };
    }));
    setAnswers({}); setI(0); setDone(false); setStart(Date.now());
  }
  async function finish() {
    if (!exam) return;
    const ok = exam.filter(q => sameSet(answers[q.id] ?? [], q.correct)).length;
    const score = Math.round((ok / exam.length) * 1000) / 10;
    const details: Record<string, { ok: number; total: number }> = {};
    for (const q of exam) { const t = q.topic || 'General'; details[t] ??= { ok: 0, total: 0 }; details[t].total++; if (sameSet(answers[q.id] ?? [], q.correct)) details[t].ok++; }
    setDone(true);
    if (canEdit) {
      const { error } = await supabase.from('pro_attempts').insert({ family_id: fid, goal_id: goal.id, total: exam.length, correct: ok, score, minutes: Math.round((Date.now() - start) / 6000) / 10, details });
      if (error) setMsg({ text: error.message, err: true }); else reload();
    }
  }

  if (!exam) {
    return (
      <section className="card stack">
        <label>¿Cuántas preguntas?
          <select value={n} onChange={e => setN(Number(e.target.value))}>
            {[10, 20, 30, 50, qs.length].filter((x, k, a) => x <= qs.length && a.indexOf(x) === k).map(x => <option key={x} value={x}>{x === qs.length ? `Todas (${x})` : x}</option>)}
          </select>
        </label>
        <p className="muted small">Las preguntas y las opciones salen en orden al azar. Al final ves tu calificación y la explicación de cada una. Para aprobar: {goal.pass_score}%.</p>
        <button onClick={begin}>Empezar simulacro</button>
      </section>
    );
  }

  if (done) {
    const ok = exam.filter(q => sameSet(answers[q.id] ?? [], q.correct)).length;
    const score = Math.round((ok / exam.length) * 1000) / 10;
    const byTopic: Record<string, { ok: number; total: number }> = {};
    for (const q of exam) { const t = q.topic || 'General'; byTopic[t] ??= { ok: 0, total: 0 }; byTopic[t].total++; if (sameSet(answers[q.id] ?? [], q.correct)) byTopic[t].ok++; }
    return (
      <>
        <section className={'card result ' + (score >= goal.pass_score ? 'pass' : 'fail')}>
          <small>Calificación</small><b>{score}%</b>
          <span>{ok} de {exam.length} correctas · {score >= goal.pass_score ? '¡Aprobarías! ✓' : `Te faltan ${Math.ceil(goal.pass_score / 100 * exam.length) - ok} para aprobar`}</span>
        </section>
        {Object.keys(byTopic).length > 1 && (
          <section className="card"><h3 style={{ marginTop: 0 }}>Por tema</h3>
            <ul className="hbars">{Object.entries(byTopic).sort((a, b) => a[1].ok / a[1].total - b[1].ok / b[1].total).map(([t, v]) => (
              <li key={t}><div className="row between nowrap"><span className="hb-name">{t}</span><b>{v.ok}/{v.total}</b></div><div className="hb-track"><i className="s1" style={{ width: `${(v.ok / v.total) * 100}%` }} /></div></li>
            ))}</ul>
            <p className="muted small">Los temas de arriba son los que más necesitan repaso.</p>
          </section>
        )}
        <ul className="list">
          {exam.map((q, k) => {
            const mine = answers[q.id] ?? [];
            const good = sameSet(mine, q.correct);
            return (
              <li key={q.id}>
                <div style={{ flex: 1 }}>
                  <b>{good ? '✓' : '✗'} {k + 1}. {q.question}</b>
                  <ol type="a" className="opts">{q.options.map((o, j) => <li key={j} className={q.correct.includes(j) ? 'pos-text' : mine.includes(j) ? 'err' : ''}>{o}{q.correct.includes(j) ? ' ✓' : mine.includes(j) ? ' (tu respuesta)' : ''}</li>)}</ol>
                  {q.explanation && <small className="muted">{q.explanation}</small>}
                </div>
              </li>
            );
          })}
        </ul>
        <button style={{ width: '100%', marginTop: 12 }} onClick={() => setExam(null)}>Otro simulacro</button>
      </>
    );
  }

  const q = exam[i];
  const multi = q.correct.length > 1;
  const mine = answers[q.id] ?? [];
  const pick = (k: number) => setAnswers(a => ({ ...a, [q.id]: multi ? (mine.includes(k) ? mine.filter(x => x !== k) : [...mine, k]) : [k] }));
  const answered = exam.filter(x => (answers[x.id] ?? []).length).length;
  return (
    <section className="card stack">
      <div className="row between"><small className="muted">Pregunta {i + 1} de {exam.length}</small><small className="muted">{answered} contestadas</small></div>
      <div className="bar"><i style={{ width: `${((i + 1) / exam.length) * 100}%` }} /></div>
      <h2 style={{ margin: '6px 0' }}>{q.question}</h2>
      {multi && <small className="muted">Elige {q.correct.length} respuestas</small>}
      <div className="stack" role={multi ? 'group' : 'radiogroup'}>
        {q.options.map((o, k) => (
          <button type="button" key={k} role={multi ? 'checkbox' : 'radio'} aria-checked={mine.includes(k)} className={'answer' + (mine.includes(k) ? ' on' : '')} onClick={() => pick(k)}>
            <span className="al">{letter(k)}</span>{o}
          </button>
        ))}
      </div>
      <div className="row">
        <button className="ghost" disabled={i === 0} onClick={() => setI(i - 1)}>‹ Anterior</button>
        {i < exam.length - 1
          ? <button style={{ flex: 1 }} onClick={() => setI(i + 1)}>Siguiente ›</button>
          : <button style={{ flex: 1 }} onClick={finish}>Terminar y calificar</button>}
      </div>
      {i < exam.length - 1 && <button className="link-btn" onClick={finish}>Terminar ahora ({answered} de {exam.length} contestadas)</button>}
    </section>
  );
}

function History({ attempts, pass }: { attempts: Attempt[]; pass: number }) {
  if (!attempts.length) return <p className="muted">Todavía no hay simulacros. Hagan el primero para ver su avance aquí.</p>;
  const last = attempts.slice(-12);
  return (
    <section className="card">
      <h3 style={{ marginTop: 0 }}>Últimos simulacros</h3>
      <div className="cols" role="group" aria-label="Calificación por simulacro" style={{ height: 160 }}>
        <span className="pass-line" style={{ bottom: `calc(${pass}% * 0.78 + 16px)` }} title={`Para aprobar: ${pass}%`} />
        {last.map(a => (
          <div key={a.id} className="col" title={`${fmtShort(a.created_at.slice(0, 10))}: ${a.score}%`} aria-label={`${fmtShort(a.created_at.slice(0, 10))}: ${a.score}%`}>
            <span className="col-track"><i className={Number(a.score) >= pass ? 's2' : 's1'} style={{ height: `${a.score}%` }} /></span>
            <span className="col-x">{Math.round(Number(a.score))}</span>
          </div>
        ))}
      </div>
      <p className="muted small">La línea marca la calificación para aprobar ({pass}%). Naranja: aprobado.</p>
      <ul className="plain-list">
        {[...attempts].reverse().slice(0, 10).map(a => <li key={a.id} className="row between nowrap"><span>{fmtShort(a.created_at.slice(0, 10))} · {a.correct}/{a.total}{a.minutes ? ` · ${a.minutes} min` : ''}</span><b>{a.score}%</b></li>)}
      </ul>
    </section>
  );
}
