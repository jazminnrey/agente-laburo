import { useEffect, useState, useCallback } from 'react';
import { api, enc } from '../api.js';
import { useBackToClose } from '../useBack.js';

const STATUSES = ['nuevo', 'me interesa', 'postulada', 'entrevista', 'descartado'];
const SOURCE_NAMES = { getonboard: 'GetOnBoard', remotive: 'Remotive', remoteok: 'RemoteOK', computrabajo: 'Computrabajo', manual: 'Cargado a mano', linkedin: 'LinkedIn', bumeran: 'Bumeran', zonajobs: 'ZonaJobs', indeed: 'Indeed', glassdoor: 'Glassdoor', otra: 'Otra fuente' };

const tone = (s) => (s == null ? 'none' : s >= 70 ? 'high' : s >= 45 ? 'mid' : 'low');

export default function Jobs({ status, onChange }) {
  const [jobs, setJobs] = useState([]);
  const [filter, setFilter] = useState({ status: '', minScore: 0, q: '' });
  const [selectedId, setSelectedId] = useState(null);
  const select = (id) => { setSelectedId(id); if (window.matchMedia('(max-width: 980px)').matches) window.scrollTo(0, 0); };
  const closeDetail = useCallback(() => setSelectedId(null), []);
  useBackToClose(Boolean(selectedId), closeDetail);
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(() => {
    const qs = `status=${enc(filter.status)}&minScore=${filter.minScore}&q=${enc(filter.q)}`;
    api.get(`/api/jobs?${qs}`).then(setJobs).catch((e) => setError(e.message));
  }, [filter]);

  useEffect(() => { load(); }, [load]);
  // Recargar cuando termina una búsqueda en curso.
  const running = status?.jobs.running;
  useEffect(() => { if (running === false) load(); }, [running, load]);

  const run = async () => {
    setError('');
    try { await api.post('/api/jobs/run'); onChange(); } catch (e) { setError(e.message); }
  };

  const selected = jobs.find((j) => j.id === selectedId);
  const lastRun = status?.lastRuns?.find((r) => r.kind === 'empleos');
  const lastInbox = status?.lastRuns?.find((r) => r.kind === 'bandeja');

  return (
    <section className="view">
      <header className="view-head">
        <div>
          <h1>Empleos</h1>
          <p className="lede">
            {jobs.length ? `${jobs.length} avisos en la lista, ordenados por cuánto encajan con tu perfil.` : 'Todavía no hay avisos. Buscá ahora o cargá uno a mano.'}
            {lastRun?.summary && ` Última búsqueda: ${lastRun.summary.nuevos} nuevos.`}
            {lastInbox?.summary && ` Última entrega de la tarea de Claude: ${lastInbox.summary.nuevos} nuevos.`}
          </p>
        </div>
        <div className="head-actions">
          <button className="btn ghost" onClick={() => setAdding((v) => !v)}>{adding ? 'Cerrar' : 'Cargar un aviso a mano'}</button>
          <button className="btn primary" onClick={run} disabled={running}>{running ? 'Buscando…' : 'Buscar avisos ahora'}</button>
        </div>
      </header>

      {error && <p className="error" role="alert">{error}</p>}
      {lastRun?.summary?.errores?.length > 0 && (
        <details className="notice">
          <summary>La última búsqueda tuvo {lastRun.summary.errores.length} problema(s)</summary>
          <ul>{lastRun.summary.errores.map((e, i) => <li key={i}>{e}</li>)}</ul>
        </details>
      )}

      {adding && <ManualJob onDone={(j) => { setAdding(false); load(); select(j.id); }} />}

      <div className="filters">
        <label>Estado
          <select value={filter.status} onChange={(e) => setFilter({ ...filter, status: e.target.value })}>
            <option value="">Todos menos descartados</option>
            {STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
        </label>
        <label>Encaje mínimo: <strong>{filter.minScore}</strong>
          <input type="range" min="0" max="90" step="5" value={filter.minScore} onChange={(e) => setFilter({ ...filter, minScore: Number(e.target.value) })} />
        </label>
        <label className="grow">Buscar
          <input type="search" placeholder="Puesto o empresa" value={filter.q} onChange={(e) => setFilter({ ...filter, q: e.target.value })} />
        </label>
      </div>

      <div className={`split ${selected ? 'has-detail' : ''}`}>
        <ul className="list" aria-label="Avisos">
          {jobs.map((j) => (
            <li key={j.id}>
              <button className={`row ${selectedId === j.id ? 'is-on' : ''}`} onClick={() => select(j.id)}>
                <span className={`score score-${tone(j.score)}`}>{j.score ?? '–'}</span>
                <span className="row-main">
                  <span className="row-title">{j.title}</span>
                  <span className="row-sub">{[j.company, j.analysis?.jornada, j.analysis?.modalidad].filter((x) => x && x !== 'no especifica').join(' / ')}</span>
                </span>
                <span className={`tag status-${j.status.replace(' ', '-')}`}>{j.status}</span>
              </button>
            </li>
          ))}
          {!jobs.length && <li className="empty">Nada con estos filtros.</li>}
        </ul>
        <div className="detail">
          {selected && <button className="back-btn" onClick={closeDetail}>← Volver a la lista</button>}
          {selected ? <JobDetail key={selected.id} job={selected} onUpdate={load} ai={status?.ai} /> : <p className="empty">Elegí un aviso para ver de qué va, qué te falta y armar el CV.</p>}
        </div>
      </div>
    </section>
  );
}

function JobDetail({ job, onUpdate, ai }) {
  const a = job.analysis || {};
  const [notes, setNotes] = useState(job.notes || '');
  const [busy, setBusy] = useState('');
  const [msg, setMsg] = useState('');

  const act = async (label, fn) => {
    setBusy(label); setMsg('');
    try { await fn(); onUpdate(); } catch (e) { setMsg(e.message); } finally { setBusy(''); }
  };

  const makeCV = () => act('cv', async () => {
    const r = await api.post(`/api/jobs/${enc(job.id)}/cv`);
    setMsg(r.descartadas?.length ? `CV listo. Saqué habilidades que no están en tu perfil: ${r.descartadas.join(', ')}.` : 'CV listo para descargar.');
  });

  return (
    <article className="sheet">
      <header className="sheet-head">
        <div className={`dial dial-${tone(job.score)}`}>
          <span className="dial-num">{job.score ?? '–'}</span>
          <span className="dial-label">{a.recomendacion === 'postularme' ? 'Postulate' : a.recomendacion === 'quizas' ? 'Puede ser' : a.recomendacion === 'no' ? 'No encaja' : 'Sin analizar'}</span>
        </div>
        <div>
          <h2>{job.title}</h2>
          <p className="meta">{job.company || 'Empresa sin nombre'}{job.location ? `, ${job.location}` : ''}</p>
          <p className="meta">{SOURCE_NAMES[job.source] || job.source}{job.url && <> / <a href={job.url} target="_blank" rel="noreferrer noopener">Abrir el aviso original</a></>}</p>
        </div>
      </header>

      {a.resumen && <p className="summary">{a.resumen}</p>}

      <dl className="facts">
        <div><dt>Jornada</dt><dd>{a.jornada || '–'}</dd></div>
        <div><dt>Modalidad</dt><dd>{a.modalidad || '–'}</dd></div>
        <div><dt>Nivel</dt><dd>{a.seniority || '–'}</dd></div>
        <div><dt>Ubicación</dt><dd>{a.ubicacion_compatible === false ? 'No te sirve' : 'Te sirve'}</dd></div>
      </dl>

      {a.excluyentes_no_cumplidos?.length > 0 && (
        <div className="callout bad"><h3>Excluyentes que no cumplís</h3><ul>{a.excluyentes_no_cumplidos.map((x, i) => <li key={i}>{x}</li>)}</ul></div>
      )}
      <div className="two">
        <div><h3>Cumplís</h3><ul className="ticks">{(a.cumple || []).map((x, i) => <li key={i}>{x}</li>)}</ul></div>
        <div><h3>Te falta o no se sabe</h3><ul className="gaps">{(a.faltan || []).map((x, i) => <li key={i}>{x}</li>)}</ul></div>
      </div>
      {a.palabras_clave?.length > 0 && (
        <div><h3>Palabras clave que busca el ATS</h3><p className="keywords">{a.palabras_clave.map((k) => <span key={k}>{k}</span>)}</p></div>
      )}
      {a.metodo && a.metodo !== 'ia' && <p className="hint">Puntaje calculado por {a.metodo}.</p>}

      <div className="actions">
        <button className="btn primary" onClick={makeCV} disabled={!ai || busy}>{busy === 'cv' ? 'Armando el CV…' : 'Armar CV para este aviso'}</button>
        {job.cv_file && <a className="btn ghost" href={`/api/cvs/${enc(job.cv_file)}`}>Descargar CV</a>}
        <button className="btn ghost" onClick={() => act('re', () => api.post(`/api/jobs/${enc(job.id)}/analyze`))} disabled={busy}>{busy === 're' ? 'Analizando…' : 'Volver a analizar'}</button>
      </div>
      {!ai && <p className="hint">Para armar CVs agregá tu API key de Claude en el archivo .env.</p>}
      {msg && <p className="note" role="status">{msg}</p>}

      <div className="status-bar" role="group" aria-label="Estado del aviso">
        {STATUSES.map((s) => (
          <button key={s} className={`chip ${job.status === s ? 'is-on' : ''}`} onClick={() => act('st', () => api.patch(`/api/jobs/${enc(job.id)}`, { status: s }))}>{s}</button>
        ))}
      </div>
      <label className="block">Notas
        <textarea rows="3" value={notes} onChange={(e) => setNotes(e.target.value)} onBlur={() => notes !== (job.notes || '') && act('n', () => api.patch(`/api/jobs/${enc(job.id)}`, { notes }))} placeholder="Ej.: me postulé el 20/12 por Bumeran" />
      </label>
    </article>
  );
}

function ManualJob({ onDone }) {
  const [f, setF] = useState({ title: '', company: '', location: '', url: '', description: '' });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const submit = async (e) => {
    e.preventDefault(); setBusy(true); setErr('');
    try { onDone(await api.post('/api/jobs/manual', f)); } catch (x) { setErr(x.message); } finally { setBusy(false); }
  };
  return (
    <form className="panel" onSubmit={submit}>
      <p className="hint">Para LinkedIn, Bumeran, Indeed o cualquier otro sitio: copiá el texto del aviso y pegalo acá. El agente lo analiza igual que los demás.</p>
      <div className="grid2">
        <label>Puesto<input required value={f.title} onChange={set('title')} /></label>
        <label>Empresa<input value={f.company} onChange={set('company')} /></label>
        <label>Ubicación<input value={f.location} onChange={set('location')} placeholder="Córdoba, remoto…" /></label>
        <label>Link<input type="url" value={f.url} onChange={set('url')} placeholder="https://" /></label>
      </div>
      <label className="block">Texto del aviso<textarea required rows="7" value={f.description} onChange={set('description')} /></label>
      {err && <p className="error" role="alert">{err}</p>}
      <button className="btn primary" disabled={busy}>{busy ? 'Analizando…' : 'Guardar y analizar'}</button>
    </form>
  );
}
