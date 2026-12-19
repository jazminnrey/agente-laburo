import { useEffect, useState } from 'react';
import { api } from '../api.js';

export default function Profile() {
  const [text, setText] = useState('');
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  useEffect(() => { api.get('/api/profile').then((p) => setText(JSON.stringify(p, null, 2))); }, []);

  const save = async () => {
    setMsg(''); setErr('');
    let parsed;
    try { parsed = JSON.parse(text); } catch (e) { setErr(`Hay un error de formato: ${e.message}`); return; }
    try { await api.put('/api/profile', parsed); setMsg('Perfil guardado.'); } catch (e) { setErr(e.message); }
  };

  return (
    <section className="view">
      <header className="view-head">
        <div>
          <h1>Mi perfil</h1>
          <p className="lede">Es la única fuente que usa el agente para puntuar avisos y armar tus CVs. Si algo no está acá, no aparece en ningún CV.</p>
        </div>
        <div className="head-actions"><button className="btn primary" onClick={save}>Guardar perfil</button></div>
      </header>
      {err && <p className="error" role="alert">{err}</p>}
      {msg && <p className="note" role="status">{msg}</p>}
      <label className="block">Perfil en formato JSON
        <textarea className="code" rows="30" spellCheck="false" value={text} onChange={(e) => setText(e.target.value)} />
      </label>
    </section>
  );
}
