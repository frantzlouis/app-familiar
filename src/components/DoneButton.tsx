import { useState } from 'react';
import type { Occurrence } from '../lib/calendar';
import { markDone, undoDone, type DoneRow, type LinkedDebt } from '../lib/eventDone';
import { mxn } from '../lib/money';
import Icon from './Icon';

type Props = {
  occ: Occurrence;
  familyId: string;
  done?: DoneRow;
  debt?: LinkedDebt;
  onChange: () => void;
};

// Botón "Pagado"/"Hecho" para una fecha de un evento. Al confirmar, si hay deuda ligada,
// ofrece restar la mensualidad del saldo.
export default function DoneButton({ occ, familyId, done, debt, onChange }: Props) {
  const [open, setOpen] = useState(false);
  const [apply, setApply] = useState(!!(debt && debt.payment && Number(debt.balance) > 0));
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  if (!occ.event) return null;
  const isPay = occ.kind === 'pago';
  const label = isPay ? 'Pagado' : 'Hecho';

  async function run(fn: () => Promise<void>) {
    setBusy(true); setErr('');
    try { await fn(); setOpen(false); onChange(); } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  }

  if (done) {
    return (
      <button type="button" className="done-btn is-done" disabled={busy} aria-label={`Desmarcar ${label.toLowerCase()}: ${occ.title}`}
        title={done.amount_applied ? `Se restaron ${mxn(done.amount_applied)} del saldo. Desmarcar los regresa.` : 'Desmarcar'}
        onClick={() => run(() => undoDone(done))}>
        <Icon name="check" size={16} /> {label}
      </button>
    );
  }

  if (!open) {
    return (
      <button type="button" className="done-btn" aria-label={`Marcar como ${label.toLowerCase()}: ${occ.title}`} onClick={e => { e.stopPropagation(); setOpen(true); }}>
        {label}
      </button>
    );
  }

  return (
    <div className="done-confirm" onClick={e => e.stopPropagation()}>
      {debt && debt.payment && Number(debt.balance) > 0 ? (
        <label className="check">
          <input type="checkbox" checked={apply} onChange={e => setApply(e.target.checked)} />
          Restar {mxn(Math.min(Number(debt.payment), Number(debt.balance)))} del saldo de {debt.name} (hoy {mxn(debt.balance)})
        </label>
      ) : null}
      <div className="row">
        <button type="button" className="small" disabled={busy} onClick={() => run(() => markDone(familyId, occ.event!.id, occ.date, apply ? debt : null))}>
          {busy ? 'Guardando…' : `Marcar ${label.toLowerCase()}`}
        </button>
        <button type="button" className="ghost small" onClick={() => setOpen(false)}>Cancelar</button>
      </div>
      {err && <p className="err small">{err}</p>}
    </div>
  );
}
