import { useEffect, useState } from 'react';
import { api } from '../api.js';

const SOURCES = [
  ['getonboard', 'GetOnBoard', 'Avisos tech de Latinoamérica, por API pública.'],
  ['remotive', 'Remotive', 'Remotos internacionales, por API pública.'],
  ['remoteok', 'RemoteOK', 'Remotos internacionales, por API pública.'],
  ['computrabajo', 'Computrabajo', 'Argentina. Lee las páginas públicas, despacio.'],
];

export default function Settings({ status }) {
  const [s, setS] = useState(null);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  useEffect(() => {
    api.get('/api/settings').then((d) => setS({
      ...d,
      keywordsText: d.keywords.join('\n'),
      ctText: d.computrabajo.map((c) => `${c.termino} | ${c.ciudad}`).join('\n'),
      leadText: d.leadQueries.join('\n'),
    }));
  }, []);

  if (!s) return <section className="view"><p className="empty">Cargando…</p></section>;
  const lines = (t) => t.split('\n').map((x) => x.trim()).filter(Boolean);

  const save = async () => {
    setMsg(''); setErr('');
    try {
      await api.put('/api/settings', {
        keywords: lines(s.keywordsText),
        computrabajo: lines(s.ctText).map((l) => { const [termino, ciudad = ''] = l.split('|').map((x) => x.trim()); return { termino, ciudad }; }),
        leadQueries: lines(s.leadText),
        sources: s.sources,
        excludeTitle: s.excludeTitle,
        maxAnalyzePerRun: Number(s.maxAnalyzePerRun),
        maxComputrabajoDetails: Number(s.maxComputrabajoDetails),
        leadsPerQuery: Number(s.leadsPerQuery),
      });
      setMsg('Configuración guardada. Se usa en la próxima búsqueda.');
    } catch (e) { setErr(e.message); }
  };

  return (
    <section className="view">
      <header className="view-head">
        <div>
          <h1>Configuración</h1>
          <p className="lede">La búsqueda automática corre con este horario: <strong>{status?.cron}</strong> (se cambia en el .env), siempre que el agente esté prendido.</p>
        </div>
        <div className="head-actions"><button className="btn primary" onClick={save}>Guardar configuración</button></div>
      </header>
      {err && <p className="error" role="alert">{err}</p>}
      {msg && <p className="note" role="status">{msg}</p>}

      <div className="settings">
        <fieldset>
          <legend>Dónde buscar</legend>
          {SOURCES.map(([id, label, hint]) => (
            <label key={id} className="check">
              <input type="checkbox" checked={Boolean(s.sources[id])} onChange={(e) => setS({ ...s, sources: { ...s.sources, [id]: e.target.checked } })} />
              <span><strong>{label}</strong> {hint}</span>
            </label>
          ))}
          <p className="hint">LinkedIn, Bumeran e Indeed no permiten que un programa lea sus avisos. Cargalos con "Cargar un aviso a mano" en Empleos.</p>
        </fieldset>

        <label className="block">Palabras clave (una por línea)
          <textarea rows="8" value={s.keywordsText} onChange={(e) => setS({ ...s, keywordsText: e.target.value })} />
        </label>
        <label className="block">Búsquedas de Computrabajo (una por línea: término | ciudad, la ciudad puede quedar vacía)
          <textarea rows="8" value={s.ctText} onChange={(e) => setS({ ...s, ctText: e.target.value })} />
        </label>
        <label className="block">Descartar títulos que coincidan con (expresión regular)
          <input value={s.excludeTitle} onChange={(e) => setS({ ...s, excludeTitle: e.target.value })} />
        </label>
        <div className="grid2">
          <label>Máximo de avisos que analiza la IA por búsqueda
            <input type="number" min="1" max="200" value={s.maxAnalyzePerRun} onChange={(e) => setS({ ...s, maxAnalyzePerRun: e.target.value })} />
          </label>
          <label>Máximo de avisos de Computrabajo que abre por búsqueda
            <input type="number" min="1" max="100" value={s.maxComputrabajoDetails} onChange={(e) => setS({ ...s, maxComputrabajoDetails: e.target.value })} />
          </label>
        </div>
        <label className="block">Búsquedas de clientes en Google Maps (una por línea)
          <textarea rows="4" value={s.leadText} onChange={(e) => setS({ ...s, leadText: e.target.value })} />
        </label>
        <fieldset className="danger">
          <legend>Empezar de cero</legend>
          <p className="hint">Borra los avisos que nunca marcaste. Se conservan los que tienen estado (me interesa, postulada, entrevista), notas o un CV armado.</p>
          <button className="btn ghost" onClick={async () => {
            if (!window.confirm('¿Borrar los avisos que no marcaste?')) return;
            try { const r = await api.post('/api/jobs/clear-untouched'); setMsg(`Listo: se borraron ${r.borrados} avisos. Buscá de nuevo desde Empleos.`); } catch (e) { setErr(e.message); }
          }}>Borrar avisos sin revisar</button>
        </fieldset>
        <label>Negocios por búsqueda (máximo 20)
          <input type="number" min="1" max="20" value={s.leadsPerQuery} onChange={(e) => setS({ ...s, leadsPerQuery: e.target.value })} />
        </label>
      </div>
    </section>
  );
}
