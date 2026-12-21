import { useEffect, useState } from 'react';
import { useSession } from '../lib/session';
import { currentSubscription, disablePush, enablePush, isIOS, isStandalone, pushSupported, sendTest } from '../lib/push';

export default function Avisos() {
  const { membership } = useSession();
  const [active, setActive] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ text: string; err?: boolean } | null>(null);
  const supported = pushSupported();
  const needsInstall = isIOS() && !isStandalone();

  useEffect(() => { currentSubscription().then(s => setActive(!!s)).catch(() => setActive(false)); }, []);

  async function run(fn: () => Promise<string | void>) {
    setBusy(true); setMsg(null);
    try { const t = await fn(); if (t) setMsg({ text: t }); }
    catch (e) { setMsg({ text: (e as Error).message || String(e), err: true }); }
    finally { setBusy(false); setActive(!!(await currentSubscription().catch(() => null))); }
  }

  return (
    <>
      <h1>Avisos en este celular</h1>
      <p className="muted">Recibe una notificación con lo que elijas en cada evento del calendario, a la hora de salir de casa y el día antes y el mismo día de cada cumpleaños. Cada celular se activa por separado.</p>

      {needsInstall ? (
        <section className="card stack">
          <h2>Primero instala la app</h2>
          <p>En iPhone los avisos solo funcionan con la app instalada en la pantalla de inicio (iOS 16.4 o posterior):</p>
          <ol>
            <li>Abre esta página en <b>Safari</b>.</li>
            <li>Toca <b>Compartir</b> → <b>Agregar a pantalla de inicio</b>.</li>
            <li>Abre la app desde el ícono nuevo y vuelve a esta pantalla.</li>
          </ol>
        </section>
      ) : !supported ? (
        <section className="card"><p>Este navegador no permite avisos. En Android usa Chrome; en iPhone, la app instalada desde Safari.</p></section>
      ) : (
        <section className="card stack">
          <p><b>Estado:</b> {active === null ? 'revisando…' : active ? 'activados en este celular ✓' : 'desactivados en este celular'}</p>
          {!active && <button disabled={busy} onClick={() => run(async () => { await enablePush(membership!.family_id); return 'Avisos activados ✓'; })}>Activar avisos</button>}
          {active && <button disabled={busy} onClick={() => run(sendTest)}>Enviar aviso de prueba</button>}
          {active && <button className="ghost" disabled={busy} onClick={() => run(async () => { await disablePush(); return 'Avisos desactivados en este celular'; })}>Desactivar en este celular</button>}
        </section>
      )}
      {msg && <p className={msg.err ? 'err' : 'muted'}>{msg.text}</p>}
    </>
  );
}
