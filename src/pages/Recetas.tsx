import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { supabase } from '../lib/supabase';
import { useSession } from '../lib/session';
import type { Person } from '../lib/types';
import Crud, { type Field } from '../components/Crud';
import { addDays, todayStr } from '../lib/creighton';
import { dayLong, period } from '../lib/report';
import { MEALS, SECTION_ORDER, TAGS, aggregate, conflicts, scaleLine, sectionOf, type Recipe } from '../lib/recipes';

type Tab = 'recetas' | 'semana' | 'super' | 'evitar';
const TABS: [Tab, string][] = [['recetas', 'Recetas'], ['semana', 'Semana'], ['super', 'Súper'], ['evitar', 'Evitar']];
type Plan = { id: string; plan_date: string; meal: string; recipe_id: string | null; free_text: string | null; servings: number | null };
type Item = { id: string; name: string; qty: string | null; section: string; checked: boolean; from_plan: boolean };
type Avoid = { id: string; person_id: string; ingredient: string; reason: string | null };
type Msg = { text: string; err?: boolean } | null;

const blankRecipe = { name: '', description: '', servings: '4', minutes: '', tags: [] as string[], ingredients: '', steps: '', notes: '', source: '' };

export default function Recetas() {
  const { membership } = useSession();
  const fid = membership!.family_id;
  const canEdit = !!membership?.is_manager;
  const [tab, setTab] = useState<Tab>('recetas');
  const [recipes, setRecipes] = useState<Recipe[]>([]);
  const [plan, setPlan] = useState<Plan[]>([]);
  const [items, setItems] = useState<Item[]>([]);
  const [avoid, setAvoid] = useState<Avoid[]>([]);
  const [people, setPeople] = useState<Person[]>([]);
  const [msg, setMsg] = useState<Msg>(null);

  const load = useCallback(async () => {
    const [r, p, i, a, pe] = await Promise.all([
      supabase.from('recipes').select('*').order('name'),
      supabase.from('meal_plan').select('*').gte('plan_date', addDays(todayStr(), -60)),
      supabase.from('shopping_items').select('*').order('name'),
      supabase.from('food_avoid').select('*'),
      supabase.from('people').select('*').order('full_name')
    ]);
    const e = [r, p, i, a, pe].find(x => x.error)?.error;
    if (e) { setMsg({ text: e.message, err: true }); return; }
    setRecipes(r.data as Recipe[]); setPlan(p.data as Plan[]); setItems(i.data as Item[]);
    setAvoid(a.data as Avoid[]); setPeople(pe.data as Person[]);
  }, []);
  useEffect(() => { load(); }, [load]);

  const nameOf = (id: string) => { const p = people.find(x => x.id === id); return p ? p.nickname || p.full_name : ''; };
  const avoidList = avoid.map(a => ({ person: nameOf(a.person_id), ingredient: a.ingredient }));

  return (
    <>
      <h1>Recetas</h1>
      <nav className="tabs" aria-label="Secciones">
        {TABS.map(([k, l]) => <button key={k} className={tab === k ? 'active' : ''} onClick={() => { setTab(k); setMsg(null); }}>{l}</button>)}
      </nav>
      {msg && <p className={msg.err ? 'err' : 'muted'}>{msg.text}</p>}
      {tab === 'recetas' && <RecipesTab {...{ fid, canEdit, recipes, avoidList, reload: load, setMsg }} />}
      {tab === 'semana' && <WeekTab {...{ fid, canEdit, recipes, plan, reload: load, setMsg, goSuper: () => setTab('super') }} />}
      {tab === 'super' && <SuperTab {...{ fid, canEdit, recipes, plan, items, reload: load, setMsg }} />}
      {tab === 'evitar' && (
        <Crud table="food_avoid" familyId={fid} canEdit={canEdit} reload={load} rows={avoid as any} addLabel="+ Ingrediente a evitar"
          empty="Agreguen lo que alguien no debe o no puede comer. Las recetas que lo lleven mostrarán un aviso."
          intro={<p className="muted small">Por ejemplo, un alimento al que alguien es alérgico o que el pediatra pidió evitar.</p>}
          fields={[
            { key: 'person_id', label: 'Persona', type: 'select', required: true, options: people.filter(p => p.circle === 'nuclear').map(p => [p.id, p.nickname || p.full_name]) },
            { key: 'ingredient', label: 'Ingrediente', type: 'text', required: true, placeholder: 'cacahuate, fresa, leche…' },
            { key: 'reason', label: 'Motivo (opcional)', type: 'text' }
          ] as Field[]}
          summary={r => ({ title: r.ingredient, sub: [nameOf(r.person_id), r.reason].filter(Boolean).join(' · ') })} />
      )}
    </>
  );
}

// ---------------------------------------------------------------- Recetas
function RecipesTab({ fid, canEdit, recipes, avoidList, reload, setMsg }: {
  fid: string; canEdit: boolean; recipes: Recipe[]; avoidList: { person: string; ingredient: string }[]; reload: () => void; setMsg: (m: Msg) => void;
}) {
  const [q, setQ] = useState('');
  const [tag, setTag] = useState('');
  const [open, setOpen] = useState<Recipe | null>(null);
  const [form, setForm] = useState<typeof blankRecipe & { id?: string } | null>(null);

  const list = recipes.filter(r => (!tag || r.tags.includes(tag)) && (!q || (r.name + ' ' + r.ingredients.join(' ')).toLowerCase().includes(q.toLowerCase())));

  if (form) return <RecipeForm {...{ fid, form, setForm, reload, setMsg, onSaved: () => setOpen(null) }} />;
  if (open) {
    const fresh = recipes.find(r => r.id === open.id) ?? open;
    return <RecipeDetail {...{ fid, canEdit, recipe: fresh, avoidList, reload, setMsg, close: () => setOpen(null),
      edit: () => setForm({ id: fresh.id, name: fresh.name, description: fresh.description ?? '', servings: String(fresh.servings), minutes: fresh.minutes ? String(fresh.minutes) : '', tags: fresh.tags, ingredients: fresh.ingredients.join('\n'), steps: fresh.steps ?? '', notes: fresh.notes ?? '', source: fresh.source ?? '' }) }} />;
  }

  return (
    <>
      <div className="row nowrap">
        <input aria-label="Buscar receta" placeholder="Buscar por nombre o ingrediente…" value={q} onChange={e => setQ(e.target.value)} style={{ flex: 1 }} />
        {canEdit && <button onClick={() => setForm({ ...blankRecipe })}>+ Receta</button>}
      </div>
      <div className="chips" role="group" aria-label="Etiqueta" style={{ margin: '10px 0' }}>
        <button type="button" aria-pressed={!tag} className={'chip pill' + (!tag ? ' on' : '')} onClick={() => setTag('')}>Todas</button>
        {TAGS.map(t => <button type="button" key={t} aria-pressed={tag === t} className={'chip pill' + (tag === t ? ' on' : '')} onClick={() => setTag(tag === t ? '' : t)}>{t}</button>)}
      </div>
      {list.length === 0 ? <p className="muted">{recipes.length ? 'Ninguna receta coincide.' : 'Todavía no hay recetas. Agreguen la primera o carguen las recetas iniciales.'}</p> : (
        <ul className="list">
          {list.map(r => {
            const c = conflicts(r, avoidList);
            return (
              <li key={r.id} className="tap" onClick={() => setOpen(r)}>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <b>{r.name}</b>
                  <div><small className="muted">{[r.minutes ? `${r.minutes} min` : null, `${r.servings} porciones`, r.tags.slice(0, 3).join(', ')].filter(Boolean).join(' · ')}</small></div>
                  {c.length > 0 && <small className="err">⚠ Lleva {c.map(x => x.ingredient).join(', ')}</small>}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}

function RecipeDetail({ fid, canEdit, recipe: r, avoidList, reload, setMsg, close, edit }: {
  fid: string; canEdit: boolean; recipe: Recipe; avoidList: { person: string; ingredient: string }[]; reload: () => void; setMsg: (m: Msg) => void; close: () => void; edit: () => void;
}) {
  const [servings, setServings] = useState(r.servings);
  const [adding, setAdding] = useState(false);
  const [date, setDate] = useState(todayStr());
  const [meal, setMeal] = useState(r.tags.includes('Desayuno') ? 'desayuno' : r.tags.includes('Cena') ? 'cena' : 'comida');
  const [confirmDel, setConfirmDel] = useState(false);
  const factor = servings / r.servings;
  const c = conflicts(r, avoidList);
  const next7 = Array.from({ length: 7 }, (_, i) => addDays(todayStr(), i));

  async function addToPlan() {
    const { error } = await supabase.from('meal_plan').insert({ family_id: fid, plan_date: date, meal, recipe_id: r.id, servings });
    if (error) { setMsg({ text: error.message, err: true }); return; }
    setAdding(false); setMsg({ text: `Agregada al plan: ${dayLong(date)}` }); reload();
  }
  async function remove() {
    if (!confirmDel) { setConfirmDel(true); return; }
    const { error } = await supabase.from('recipes').delete().eq('id', r.id);
    if (error) { setMsg({ text: error.message, err: true }); return; }
    close(); reload();
  }

  return (
    <article className="card stack recipe">
      <button className="link-btn" onClick={close}>‹ Todas las recetas</button>
      <h2 style={{ margin: 0, fontSize: 22 }}>{r.name}</h2>
      {r.description && <p className="muted" style={{ margin: 0 }}>{r.description}</p>}
      <div className="chips">{r.tags.map(t => <span key={t} className="tag" style={{ marginLeft: 0 }}>{t}</span>)}</div>
      {c.length > 0 && <p className="err">⚠ Lleva {c.map(x => `${x.ingredient} (${x.person} lo evita)`).join(', ')}</p>}
      <div className="row between">
        <span className="muted">{r.minutes ? `${r.minutes} min` : ''}</span>
        <div className="row nowrap" aria-label="Porciones">
          <button className="ghost small" aria-label="Menos porciones" onClick={() => setServings(s => Math.max(1, s - 1))}>−</button>
          <b>{servings} porciones</b>
          <button className="ghost small" aria-label="Más porciones" onClick={() => setServings(s => s + 1)}>+</button>
        </div>
      </div>
      <h3>Ingredientes</h3>
      <ul className="ingr">{r.ingredients.map((l, i) => <li key={i}>{scaleLine(l, factor)}</li>)}</ul>
      {r.steps && <><h3>Preparación</h3><p className="steps">{r.steps}</p></>}
      {r.notes && <><h3>Notas</h3><p className="steps">{r.notes}</p></>}
      {r.source && <p className="small">Fuente: {/^https?:\/\//.test(r.source) ? <a href={r.source} target="_blank" rel="noreferrer">{r.source}</a> : r.source}</p>}
      {canEdit && !adding && <button onClick={() => setAdding(true)}>Agregar a la semana</button>}
      {adding && (
        <div className="card stack" style={{ background: 'var(--bg)' }}>
          <div className="row">
            <label style={{ flex: 1 }}>Día<select value={date} onChange={e => setDate(e.target.value)}>{next7.map(d => <option key={d} value={d}>{dayLong(d)}</option>)}</select></label>
            <label style={{ flex: 1 }}>Comida<select value={meal} onChange={e => setMeal(e.target.value)}>{MEALS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
          </div>
          <div className="row"><button onClick={addToPlan}>Agregar ({servings} porciones)</button><button className="ghost" onClick={() => setAdding(false)}>Cancelar</button></div>
        </div>
      )}
      {canEdit && <div className="row"><button className="ghost" onClick={edit}>Editar</button><button className={confirmDel ? 'danger' : 'ghost'} onClick={remove}>{confirmDel ? '¿Seguro?' : 'Borrar'}</button></div>}
    </article>
  );
}

function RecipeForm({ fid, form, setForm, reload, setMsg, onSaved }: {
  fid: string; form: typeof blankRecipe & { id?: string }; setForm: (f: any) => void; reload: () => void; setMsg: (m: Msg) => void; onSaved: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const set = (k: string, v: any) => setForm({ ...form, [k]: v });
  async function save(e: FormEvent) {
    e.preventDefault(); setBusy(true);
    const row = {
      family_id: fid, name: form.name.trim(), description: form.description.trim() || null,
      servings: Math.max(1, Number(form.servings) || 4), minutes: form.minutes ? Number(form.minutes) : null, tags: form.tags,
      ingredients: form.ingredients.split('\n').map(l => l.trim()).filter(Boolean),
      steps: form.steps.trim() || null, notes: form.notes.trim() || null, source: form.source.trim() || null
    };
    const { error } = form.id ? await supabase.from('recipes').update(row).eq('id', form.id) : await supabase.from('recipes').insert(row);
    setBusy(false);
    if (error) { setMsg({ text: error.message, err: true }); return; }
    setForm(null); onSaved(); setMsg({ text: 'Receta guardada ✓' }); reload();
  }
  return (
    <form className="card stack" onSubmit={save}>
      <h2 style={{ margin: 0 }}>{form.id ? 'Editar receta' : 'Nueva receta'}</h2>
      <label>Nombre<input required value={form.name} onChange={e => set('name', e.target.value)} /></label>
      <label>Descripción corta<input value={form.description} onChange={e => set('description', e.target.value)} /></label>
      <div className="row">
        <label style={{ flex: 1 }}>Porciones<input type="number" min="1" value={form.servings} onChange={e => set('servings', e.target.value)} /></label>
        <label style={{ flex: 1 }}>Minutos<input type="number" min="0" value={form.minutes} onChange={e => set('minutes', e.target.value)} /></label>
      </div>
      <fieldset className="seg"><legend>Etiquetas</legend>
        <div className="chips">{TAGS.map(t => { const on = form.tags.includes(t); return <button type="button" key={t} aria-pressed={on} className={'chip pill' + (on ? ' on' : '')} onClick={() => set('tags', on ? form.tags.filter(x => x !== t) : [...form.tags, t])}>{t}</button>; })}</div>
      </fieldset>
      <label>Ingredientes (uno por renglón)
        <textarea rows={7} value={form.ingredients} onChange={e => set('ingredients', e.target.value)} placeholder={'2 tazas arroz\n1/2 cebolla\n2 dientes ajo\n1 pechuga de pollo'} />
        <small className="muted">Empieza con la cantidad y la unidad (taza, cda, g, pza…) para que se sumen bien en la lista del súper.</small>
      </label>
      <label>Preparación<textarea rows={6} value={form.steps} onChange={e => set('steps', e.target.value)} /></label>
      <label>Notas<textarea rows={2} value={form.notes} onChange={e => set('notes', e.target.value)} placeholder="Para el bebé: sin sal, en trozos pequeños…" /></label>
      <label>Fuente (opcional)<input value={form.source} onChange={e => set('source', e.target.value)} placeholder="Libro, página web, la abuela…" /></label>
      <div className="row"><button disabled={busy}>{busy ? 'Guardando…' : 'Guardar'}</button><button type="button" className="ghost" onClick={() => setForm(null)}>Cancelar</button></div>
    </form>
  );
}

// ---------------------------------------------------------------- Semana
function WeekTab({ fid, canEdit, recipes, plan, reload, setMsg, goSuper }: {
  fid: string; canEdit: boolean; recipes: Recipe[]; plan: Plan[]; reload: () => void; setMsg: (m: Msg) => void; goSuper: () => void;
}) {
  const [anchor, setAnchor] = useState(todayStr());
  const [adding, setAdding] = useState<string | null>(null);
  const [meal, setMeal] = useState('comida');
  const [recipeId, setRecipeId] = useState('');
  const [free, setFree] = useState('');
  const per = period('semana', anchor);
  const days = Array.from({ length: 7 }, (_, i) => addDays(per.from, i));
  const rName = (id: string | null) => recipes.find(r => r.id === id)?.name ?? '';

  async function add(day: string) {
    if (!recipeId && !free.trim()) return;
    const r = recipes.find(x => x.id === recipeId);
    const { error } = await supabase.from('meal_plan').insert({ family_id: fid, plan_date: day, meal, recipe_id: recipeId || null, free_text: recipeId ? null : free.trim(), servings: r?.servings ?? null });
    if (error) { setMsg({ text: error.message, err: true }); return; }
    setAdding(null); setRecipeId(''); setFree(''); reload();
  }
  async function del(id: string) {
    const { error } = await supabase.from('meal_plan').delete().eq('id', id);
    if (error) setMsg({ text: error.message, err: true }); else reload();
  }

  return (
    <>
      <div className="row between nowrap">
        <button className="ghost" aria-label="Semana anterior" onClick={() => setAnchor(addDays(anchor, -7))}>‹</button>
        <h2 style={{ margin: 0, textAlign: 'center' }}>{per.label}</h2>
        <button className="ghost" aria-label="Semana siguiente" onClick={() => setAnchor(addDays(anchor, 7))}>›</button>
      </div>
      {days.map(day => {
        const entries = plan.filter(p => p.plan_date === day);
        return (
          <section key={day} className={'card day-plan' + (day === todayStr() ? ' is-today' : '')}>
            <div className="row between"><b className="cap-inline">{dayLong(day)}</b>
              {canEdit && adding !== day && <button className="ghost small" onClick={() => { setAdding(day); setMeal('comida'); }}>+ Agregar</button>}</div>
            {MEALS.map(([m, l]) => {
              const es = entries.filter(e => e.meal === m);
              return es.length ? (
                <div key={m} className="meal-row"><small className="muted">{l}</small>
                  {es.map(e => <span key={e.id} className="meal-chip">{e.recipe_id ? rName(e.recipe_id) : e.free_text}
                    {canEdit && <button className="x" aria-label={`Quitar ${e.recipe_id ? rName(e.recipe_id) : e.free_text}`} onClick={() => del(e.id)}>×</button>}</span>)}
                </div>
              ) : null;
            })}
            {entries.length === 0 && adding !== day && <small className="muted">Sin plan</small>}
            {adding === day && (
              <div className="stack" style={{ marginTop: 8 }}>
                <select aria-label="Comida" value={meal} onChange={e => setMeal(e.target.value)}>{MEALS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
                <select aria-label="Receta" value={recipeId} onChange={e => setRecipeId(e.target.value)}>
                  <option value="">— Elegir receta —</option>{recipes.map(r => <option key={r.id} value={r.id}>{r.name}</option>)}
                </select>
                {!recipeId && <input aria-label="O escribir algo sin receta" placeholder="O escribe algo sin receta (ej. Tacos fuera)" value={free} onChange={e => setFree(e.target.value)} />}
                <div className="row"><button className="small" onClick={() => add(day)}>Agregar</button><button className="ghost small" onClick={() => setAdding(null)}>Cancelar</button></div>
              </div>
            )}
          </section>
        );
      })}
      <button style={{ width: '100%' }} onClick={goSuper}>Ir a la lista del súper</button>
    </>
  );
}

// ---------------------------------------------------------------- Súper
function SuperTab({ fid, canEdit, recipes, plan, items, reload, setMsg }: {
  fid: string; canEdit: boolean; recipes: Recipe[]; plan: Plan[]; items: Item[]; reload: () => void; setMsg: (m: Msg) => void;
}) {
  const [name, setName] = useState('');
  const [qty, setQty] = useState('');
  const [busy, setBusy] = useState(false);
  const week = period('semana', todayStr());
  const nextWeek = period('semana', addDays(todayStr(), 7));
  const grouped = useMemo(() => SECTION_ORDER.map(s => [s, items.filter(i => i.section === s).sort((a, b) => Number(a.checked) - Number(b.checked))] as const).filter(([, l]) => l.length), [items]);

  async function generate(from: string, to: string, label: string) {
    setBusy(true);
    const lines = plan.filter(p => p.plan_date >= from && p.plan_date <= to && p.recipe_id).flatMap(p => {
      const r = recipes.find(x => x.id === p.recipe_id);
      return r ? r.ingredients.map(line => ({ line, factor: (p.servings ?? r.servings) / r.servings })) : [];
    });
    if (!lines.length) { setBusy(false); setMsg({ text: `No hay recetas en el plan de ${label}.`, err: true }); return; }
    await supabase.from('shopping_items').delete().eq('family_id', fid).eq('from_plan', true).eq('checked', false);
    const rows = aggregate(lines).map(a => ({ family_id: fid, name: a.name, qty: a.qty || null, section: a.section, from_plan: true }));
    const { error } = await supabase.from('shopping_items').insert(rows);
    setBusy(false);
    if (error) { setMsg({ text: error.message, err: true }); return; }
    setMsg({ text: `Lista generada con ${rows.length} ingredientes de ${label}. Quiten lo que ya tengan en casa.` }); reload();
  }
  async function addItem(e: FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    const { error } = await supabase.from('shopping_items').insert({ family_id: fid, name: name.trim(), qty: qty.trim() || null, section: sectionOf(name) });
    if (error) { setMsg({ text: error.message, err: true }); return; }
    setName(''); setQty(''); reload();
  }
  const toggle = async (i: Item) => { await supabase.from('shopping_items').update({ checked: !i.checked }).eq('id', i.id); reload(); };
  const remove = async (i: Item) => { await supabase.from('shopping_items').delete().eq('id', i.id); reload(); };
  const clearChecked = async () => { await supabase.from('shopping_items').delete().eq('family_id', fid).eq('checked', true); reload(); };

  return (
    <>
      {canEdit && (
        <>
          <div className="row">
            <button disabled={busy} onClick={() => generate(week.from, week.to, 'esta semana')}>Generar de esta semana</button>
            <button className="ghost" disabled={busy} onClick={() => generate(nextWeek.from, nextWeek.to, 'la próxima semana')}>De la próxima</button>
          </div>
          <form className="row nowrap" onSubmit={addItem} style={{ margin: '12px 0' }}>
            <input aria-label="Artículo" placeholder="Agregar artículo…" value={name} onChange={e => setName(e.target.value)} style={{ flex: 2 }} />
            <input aria-label="Cantidad" placeholder="Cant." value={qty} onChange={e => setQty(e.target.value)} style={{ flex: 1 }} />
            <button aria-label="Agregar artículo">+</button>
          </form>
        </>
      )}
      {items.length === 0 && <p className="muted">La lista está vacía.</p>}
      {grouped.map(([sec, list]) => (
        <section key={sec} className="card">
          <h3 style={{ marginTop: 0 }}>{sec}</h3>
          <ul className="shop">
            {list.map(i => (
              <li key={i.id} className={i.checked ? 'done' : ''}>
                <label className="check"><input type="checkbox" disabled={!canEdit} checked={i.checked} onChange={() => toggle(i)} /> <span>{i.name}{i.qty ? <small className="muted"> · {i.qty}</small> : null}</span></label>
                {canEdit && <button className="x" aria-label={`Quitar ${i.name}`} onClick={() => remove(i)}>×</button>}
              </li>
            ))}
          </ul>
        </section>
      ))}
      {canEdit && items.some(i => i.checked) && <button className="ghost" style={{ width: '100%' }} onClick={clearChecked}>Borrar lo ya comprado</button>}
    </>
  );
}
