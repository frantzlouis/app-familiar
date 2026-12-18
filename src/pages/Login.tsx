import { useState, type FormEvent } from 'react';
import { supabase } from '../lib/supabase';

// Acceso con código de 6 a 8 dígitos por correo.
// (No usamos enlace mágico: en iPhone la app instalada no comparte sesión con Safari.)
export default function Login() {
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');

  async function send(e: FormEvent) {
    e.preventDefault();
    setBusy(true); setMsg('');
    const { error } = await supabase.auth.signInWithOtp({ email: email.trim().toLowerCase(), options: { shouldCreateUser: true } });
    setBusy(false);
    if (error) setMsg(error.message);
    else { setSent(true); setMsg('Te enviamos un código. Revisa tu correo (también spam).'); }
  }

  async function verify(e: FormEvent) {
    e.preventDefault();
    setBusy(true); setMsg('');
    const { error } = await supabase.auth.verifyOtp({ email: email.trim().toLowerCase(), token: code.trim(), type: 'email' });
    setBusy(false);
    if (error) setMsg('Código incorrecto o vencido. Pide uno nuevo.');
  }

  return (
    <div className="center card">
      <h1>App familiar</h1>
      {!sent ? (
        <form onSubmit={send} className="stack">
          <label>Correo
            <input type="email" required autoComplete="email" value={email} onChange={e => setEmail(e.target.value)} placeholder="tu@correo.com" />
          </label>
          <button disabled={busy}>{busy ? 'Enviando…' : 'Enviar código'}</button>
        </form>
      ) : (
        <form onSubmit={verify} className="stack">
          <label>Código del correo
            <input inputMode="numeric" autoComplete="one-time-code" required value={code} onChange={e => setCode(e.target.value)} placeholder="123456" />
          </label>
          <button disabled={busy}>{busy ? 'Entrando…' : 'Entrar'}</button>
          <button type="button" className="ghost" onClick={() => { setSent(false); setCode(''); setMsg(''); }}>Usar otro correo</button>
        </form>
      )}
      {msg && <p className="muted">{msg}</p>}
    </div>
  );
}
