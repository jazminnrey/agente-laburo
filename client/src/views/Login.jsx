import { useState } from 'react';
import { api } from '../api.js';

export default function Login({ cloud, offline, onRetry, onDone }) {
  const [codigo, setCodigo] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  const submit = async (e) => {
    e.preventDefault(); setBusy(true); setErr('');
    try { await api.post('/api/login', { codigo }); onDone(); } catch (x) { setErr(x.message); } finally { setBusy(false); }
  };

  return (
    <main className="gate">
      <div className="gate-card">
        <span className="brand-mark big" aria-hidden="true">L</span>
        <h1>Laburo Agent</h1>
        {offline ? (
          <>
            <p className="lede">No encuentro el agente. Si lo usás en tu casa, fijate que la compu esté prendida con el agente corriendo y que el celular esté en el mismo Wi-Fi. Si está en internet, revisá tu conexión.</p>
            <button className="btn primary wide" onClick={onRetry}>Probar de nuevo</button>
          </>
        ) : (
          <form onSubmit={submit}>
            {cloud
              ? <p className="lede">Escribí tu código de acceso (el que cargaste en Render como <strong>CODIGO_CELULAR</strong>). Se pide una sola vez por aparato.</p>
              : <p className="lede">Escribí el código de acceso. Lo ves en la compu, en <strong>Configuración</strong>, o escaneá el QR que aparece ahí.</p>}
            <label className="block">Código
              <input
                className="code-input" value={codigo} onChange={(e) => setCodigo(e.target.value)} required
                autoComplete="one-time-code" autoCapitalize="characters" autoCorrect="off" spellCheck="false" placeholder={cloud ? 'Tu código' : 'XXXXX-XXXXX'}
              />
            </label>
            {err && <p className="error" role="alert">{err}</p>}
            <button className="btn primary wide" disabled={busy}>{busy ? 'Entrando…' : 'Entrar'}</button>
          </form>
        )}
      </div>
    </main>
  );
}
