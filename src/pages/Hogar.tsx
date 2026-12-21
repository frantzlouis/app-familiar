import { useCallback, useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import { useSession } from '../lib/session';
import Crud, { type Field } from '../components/Crud';
import { syncEvent, deleteLinkedEvent } from '../lib/eventSync';
import { fmtShort, todayStr } from '../lib/creighton';
import { MONTHS, daysInMonth, ymd } from '../lib/calendar';
import { mxn } from '../lib/money';

type Row = { id: string } & Record<string, any>;
type Tab = 'cosas' | 'mantenimiento';

const CATS: [string, string][] = [['vehiculo', 'Vehículo'], ['electrodomestico', 'Electrodoméstico'], ['muebles', 'Muebles'], ['electronica', 'Electrónica'], ['oficina', 'Oficina en casa'], ['herramienta', 'Herramienta'], ['otro', 'Otro']];
const KINDS: [string, string][] = [['servicio', 'Servicio / mantenimiento'], ['verificacion', 'Verificación'], ['refrendo', 'Refrendo / tenencia'], ['seguro', 'Seguro'], ['limpieza', 'Limpieza'], ['otro', 'Otro']];
const REPEATS: [string, string][] = [['none', 'Una sola vez'], ['monthly', 'Cada mes'], ['yearly', 'Cada año']];

// Estado de México: color de engomado y primer mes de cada periodo según el último dígito de la placa
const ENGOMADO: Record<number, { color: string; m: number }> = {
  5: { color: 'Amarillo', m: 1 }, 6: { color: 'Amarillo', m: 1 }, 7: { color: 'Rosa', m: 2 }, 8: { color: 'Rosa', m: 2 },
  3: { color: 'Rojo', m: 3 }, 4: { color: 'Rojo', m: 3 }, 1: { color: 'Verde', m: 4 }, 2: { color: 'Verde', m: 4 },
  9: { color: 'Azul', m: 5 }, 0: { color: 'Azul', m: 5 }
};
const label = (o: [string, string][], v: string) => o.find(x => x[0] === v)?.[1] ?? v;

// Próxima fecha límite (último día del segundo mes) para un periodo que empieza en el mes m
function nextDeadline(m: number): string {
  const t = todayStr();
  const [y] = t.split('-').map(Number);
  const end = m + 1;
  const d = ymd(y, end, daysInMonth(y, end));
  return d >= t ? d : ymd(y + 1, end, daysInMonth(y + 1, end));
}
function nextMarch31(): string {
  const t = todayStr(); const y = Number(t.slice(0, 4));
  return t <= `${y}-03-31` ? `${y}-03-31` : `${y + 1}-03-31`;
}

export default function Hogar() {
  const { membership } = useSession();
  const fid = membership!.family_id;
  const canEdit = !!membership?.is_manager;
  const [tab, setTab] = useState<Tab>('cosas');
  const [items, setItems] = useState<Row[]>([]);
  const [maint, setMaint] = useState<Row[]>([]);
  const [docs, setDocs] = useState<Row[]>([]);
  const [msg, setMsg] = useState<{ text: string; err?: boolean } | null>(null);

  const load = useCallback(async () => {
    const [b, m, d] = await Promise.all([
      supabase.from('belongings').select('*').order('name'),
      supabase.from('maintenance').select('*').order('due_date'),
      supabase.from('documents').select('id, title').order('title')
    ]);
    const e = [b, m, d].find(x => x.error)?.error;
    if (e) { setMsg({ text: e.message, err: true }); return; }
    setItems(b.data as Row[]); setMaint(m.data as Row[]); setDocs(d.data as Row[]);
  }, []);
  useEffect(() => { load(); }, [load]);

  const itemOpts: [string, string][] = items.map(i => [i.id, i.name]);
  const docOpts: [string, string][] = docs.map(d => [d.id, d.title]);
  const itemName = (id: string | null) => (id ? items.find(i => i.id === id)?.name ?? '' : '');

  async function syncMaint(r: Row) {
    const alert = ['verificacion', 'refrendo', 'seguro'].includes(r.kind);
    await syncEvent('maintenance', r, fid, {
      title: `${r.title}${r.belonging_id ? ` (${itemName(r.belonging_id)})` : ''}`,
      kind: r.kind === 'refrendo' ? 'pago' : 'otro', start_date: r.due_date, all_day: true, repeat: r.repeat,
      notes: r.notes, reminders: alert ? [43200, 10080, 1440] : [10080, 1440]
    });
  }

  async function createCarAlerts(car: Row) {
    const e = ENGOMADO[car.plate_digit];
    if (!e) return;
    const existing = maint.filter(m => m.belonging_id === car.id && ['verificacion', 'refrendo'].includes(m.kind));
    if (existing.length && !confirm('Este vehículo ya tiene avisos de verificación o refrendo. ¿Crear otros?')) return;
    const p1 = `${MONTHS[e.m - 1]} y ${MONTHS[e.m]}`;
    const p2 = `${MONTHS[e.m + 5]} y ${MONTHS[e.m + 6]}`;
    const rows = [
      { title: `Verificación (1er semestre, engomado ${e.color.toLowerCase()})`, kind: 'verificacion', due_date: nextDeadline(e.m), repeat: 'yearly',
        notes: `Periodo: ${p1}. Fecha límite: último día del periodo. Saca cita en citaverificacion.edomex.gob.mx. Confirma cada año el calendario oficial.` },
      { title: `Verificación (2º semestre, engomado ${e.color.toLowerCase()})`, kind: 'verificacion', due_date: nextDeadline(e.m + 6), repeat: 'yearly',
        notes: `Periodo: ${p2}. Fecha límite: último día del periodo. Saca cita en citaverificacion.edomex.gob.mx. Confirma cada año el calendario oficial.` },
      { title: 'Refrendo y tenencia (fecha tentativa)', kind: 'refrendo', due_date: nextMarch31(), repeat: 'yearly',
        notes: 'Pagar el refrendo a tiempo da el subsidio de tenencia. La fecha cambia cada año (en 2026 fue el 6 de abril): confírmala en tenencia.edomex.gob.mx y ajusta este aviso.' }
    ];
    for (const r of rows) {
      const { data, error } = await supabase.from('maintenance').insert({ family_id: fid, belonging_id: car.id, ...r }).select().single();
      if (error) { setMsg({ text: error.message, err: true }); return; }
      await syncMaint(data as Row);
    }
    setMsg({ text: 'Listo: se crearon los avisos de verificación y refrendo en Mantenimiento y en el Calendario.' });
    setTab('mantenimiento'); load();
  }

  const itemFields: Field[] = [
    { key: 'name', label: 'Nombre', type: 'text', required: true, placeholder: 'Auto, refrigerador, laptop…' },
    { key: 'category', label: 'Categoría', type: 'select', options: CATS, required: true },
    { key: 'plate_digit', label: 'Último dígito de la placa', type: 'number', showIf: d => d.category === 'vehiculo', help: 'Con él se calculan los meses de verificación (Estado de México).' },
    { key: 'brand', label: 'Marca', type: 'text' },
    { key: 'model', label: 'Modelo', type: 'text' },
    { key: 'location', label: 'Dónde está', type: 'text', placeholder: 'Cocina, oficina, cochera…' },
    { key: 'purchase_date', label: 'Fecha de compra', type: 'date' },
    { key: 'price', label: 'Precio', type: 'money' },
    { key: 'store', label: 'Dónde se compró', type: 'text' },
    { key: 'warranty_until', label: 'Garantía hasta', type: 'date', help: 'Se agrega al Calendario con aviso un mes antes de que termine.' },
    { key: 'document_id', label: 'Factura o garantía (en Documentos)', type: 'select', options: docOpts },
    { key: 'notes', label: 'Notas', type: 'textarea', placeholder: 'Número de serie, teléfono de servicio…' }
  ];
  const maintFields: Field[] = [
    { key: 'title', label: 'Qué hay que hacer', type: 'text', required: true, list: ['Servicio del auto', 'Cambio de aceite', 'Afinación', 'Rotar llantas', 'Renovar seguro del auto', 'Limpiar tinaco', 'Fumigar', 'Cambiar filtro de agua', 'Mantenimiento del boiler', 'Limpiar campana'] },
    { key: 'belonging_id', label: 'De qué', type: 'select', options: itemOpts },
    { key: 'kind', label: 'Tipo', type: 'select', options: KINDS, required: true },
    { key: 'due_date', label: 'Fecha', type: 'date', required: true },
    { key: 'repeat', label: 'Se repite', type: 'select', options: REPEATS, required: true },
    { key: 'notes', label: 'Notas', type: 'textarea' }
  ];

  return (
    <>
      <h1>Hogar y pertenencias</h1>
      <nav className="tabs" aria-label="Secciones">
        <button className={tab === 'cosas' ? 'active' : ''} onClick={() => setTab('cosas')}>Pertenencias</button>
        <button className={tab === 'mantenimiento' ? 'active' : ''} onClick={() => setTab('mantenimiento')}>Mantenimiento</button>
      </nav>
      {msg && <p className={msg.err ? 'err' : 'muted'} role="status">{msg.text}</p>}

      {tab === 'cosas' && <Crud table="belongings" familyId={fid} canEdit={canEdit} reload={load} rows={items} fields={itemFields}
        addLabel="+ Pertenencia" defaults={{ category: 'electrodomestico' }} empty="Registren el auto, electrodomésticos, muebles y equipo de oficina."
        onSaved={async r => {
          await syncEvent('belongings', r, fid, r.warranty_until ? { title: `Termina garantía: ${r.name}`, kind: 'otro', start_date: r.warranty_until, all_day: true, reminders: [43200, 10080] } : null);
        }}
        onDeleted={r => deleteLinkedEvent(r)}
        summary={r => ({
          title: r.name,
          sub: [label(CATS, r.category), [r.brand, r.model].filter(Boolean).join(' '), r.location, r.warranty_until ? `Garantía hasta ${fmtShort(r.warranty_until)}` : null, r.document_id ? `Factura: ${docOpts.find(d => d[0] === r.document_id)?.[1] ?? ''}` : null].filter(Boolean).join(' · '),
          right: r.price != null ? mxn(r.price) : undefined
        })}
        extra={r => {
          if (r.category !== 'vehiculo' || r.plate_digit == null) return null;
          const e = ENGOMADO[r.plate_digit];
          return (
            <div className="car-box" onClick={ev => ev.stopPropagation()}>
              <small>Engomado <b>{e.color.toLowerCase()}</b> · verifica en {MONTHS[e.m - 1]}–{MONTHS[e.m]} y {MONTHS[e.m + 5]}–{MONTHS[e.m + 6]}</small>
              {canEdit && <button type="button" className="ghost small" onClick={() => createCarAlerts(r)}>Crear avisos de verificación y refrendo</button>}
            </div>
          );
        }} />}

      {tab === 'mantenimiento' && <Crud table="maintenance" familyId={fid} canEdit={canEdit} reload={load} rows={maint} fields={maintFields}
        addLabel="+ Mantenimiento" defaults={{ kind: 'servicio', repeat: 'none', due_date: todayStr() }}
        empty="Servicios del auto, verificación, refrendo, limpieza del tinaco…"
        intro={<p className="muted small">Cada pendiente se agrega al Calendario con aviso. Verificación, refrendo y seguro avisan desde un mes antes.</p>}
        onSaved={syncMaint} onDeleted={r => deleteLinkedEvent(r)}
        summary={r => ({ title: r.title, sub: [itemName(r.belonging_id), label(KINDS, r.kind), fmtShort(r.due_date), r.repeat !== 'none' ? label(REPEATS, r.repeat) : null].filter(Boolean).join(' · '), right: r.repeat === 'none' && r.due_date < todayStr() ? 'Vencido' : undefined })}
        extra={r => r.notes ? <div><small className="muted">{r.notes}</small></div> : null} />}
    </>
  );
}
