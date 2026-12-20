import { useEffect, useState, useCallback } from 'react';
import { api, enc } from '../api.js';
import { useBackToClose } from '../useBack.js';

const STATUSES = ['nuevo', 'contactado', 'respondió', 'cliente', 'descartado'];
const tone = (s) => (s == null ? 'none' : s >= 60 ? 'high' : s >= 30 ? 'mid' : 'low');

export default function Leads({ status, onChange }) {
  const [leads, setLeads] = useState([]);
  const [filterStatus, setFilterStatus] = useState('');
  const [search, setSearch] = useState('');
  const [searches, setSearches] = useState([]);
  const [queries, setQueries] = useState('');
  const [selectedId, setSelectedId] = useState(null);
  const select = (id) => { setSelectedId(id); if (window.matchMedia('(max-width: 980px)').matches) window.scrollTo(0, 0); };
  const closeDetail = useCallback(() => setSelectedId(null), []);
  useBackToClose(Boolean(selectedId), closeDetail);
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(() => {
    api.get(`/api/leads?status=${enc(filterStatus)}&search=${enc(search)}`).then(setLeads).catch((e) => setError(e.message));
    api.get('/api/leads/searches').then(setSearches).catch(() => {});
  }, [filterStatus, search]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => { api.get('/api/settings').then((s) => setQueries((s.leadQueries || []).join('\n'))); }, []);
  const running = status?.leads.running;
  const lastRun = status?.lastRuns?.find((r) => r.kind === 'clientes');
  // Al terminar una búsqueda, mostrar solo lo que trajo esa búsqueda (si fue una sola).
  const [justRan, setJustRan] = useState(false);
  useEffect(() => {
    if (running !== false) return;
    if (justRan && lastRun?.summary?.consultas?.length === 1) setSearch(lastRun.summary.consultas[0]);
    setJustRan(false);
    load();
  }, [running]); // eslint-disable-line react-hooks/exhaustive-deps

  const run = async () => {
    setError('');
    try {
      await api.post('/api/leads/run', { queries: queries.split('\n').map((q) => q.trim()).filter(Boolean) });
      setJustRan(true);
      onChange();
    } catch (e) { setError(e.message); }
  };

  const selected = leads.find((l) => l.id === selectedId);

  return (
    <section className="view">
      <header className="view-head">
        <div>
          <h1>Clientes para tu agencia</h1>
          <p className="lede">Negocios cuya web (o falta de web) deja lugar para tu propuesta. Más arriba, más oportunidad.</p>
        </div>
        <div className="head-actions">
          <button className="btn ghost" onClick={() => setAdding((v) => !v)}>{adding ? 'Cerrar' : 'Agregar un negocio a mano'}</button>
        </div>
      </header>

      {error && <p className="error" role="alert">{error}</p>}
      {adding && <ManualLead onDone={(l) => { setAdding(false); load(); select(l.id); }} />}

      <div className="panel search-panel">
        <label className="block">Qué buscar: rubro y ciudad (una búsqueda por línea)
          <textarea rows="3" value={queries} onChange={(e) => setQueries(e.target.value)} placeholder="tienda de ropa en Córdoba, Argentina" />
        </label>
        <div className="row-actions">
          <button className="btn primary" onClick={run} disabled={running || !status}>{running ? 'Buscando y auditando…' : 'Buscar negocios y auditar sus webs'}</button>
          {status && !status.places && <span className="hint">Busca en OpenStreetMap (gratis). Escribí rubro y ciudad, por ejemplo "peluquería en Villa María, Córdoba". Tiene menos negocios que Google Maps.</span>}
          {status?.places && <span className="hint">Busca en Google Maps. Cada búsqueda usa crédito de Google (tiene un cupo mensual gratis).</span>}
        </div>
        {running && status?.leads.step && <p className="hint">{status.leads.step}</p>}
        {!running && lastRun?.summary && (
          <p className="hint">
            Última búsqueda: {lastRun.summary.encontrados ?? '?'} negocios encontrados, {lastRun.summary.nuevos} nuevos en tu lista
            {lastRun.summary.encontrados > 0 && lastRun.summary.nuevos === 0 && ' (los demás ya estaban)'}.
          </p>
        )}
        {!running && lastRun?.summary?.errores?.length > 0 && (
          <details className="notice" open>
            <summary>La última búsqueda tuvo {lastRun.summary.errores.length} problema(s)</summary>
            <ul>{lastRun.summary.errores.map((e, i) => <li key={i}>{e}</li>)}</ul>
          </details>
        )}
      </div>

      <div className="filters">
        <label>Búsqueda
          <select value={search} onChange={(e) => setSearch(e.target.value)}>
            <option value="">Todas</option>
            {searches.map((s) => <option key={s.query} value={s.query}>{s.query} ({s.n})</option>)}
          </select>
        </label>
        <label>Estado
          <select value={filterStatus} onChange={(e) => setFilterStatus(e.target.value)}>
            <option value="">Todos menos descartados</option>
            {STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
        </label>
      </div>

      <div className={`split ${selected ? 'has-detail' : ''}`}>
        <ul className="list" aria-label="Negocios">
          {leads.map((l) => (
            <li key={l.id}>
              <button className={`row ${selectedId === l.id ? 'is-on' : ''}`} onClick={() => select(l.id)}>
                <span className={`score score-${tone(l.opportunity)}`}>{l.opportunity ?? '–'}</span>
                <span className="row-main">
                  <span className="row-title">{l.name}</span>
                  <span className="row-sub">{l.website ? l.website.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '') : 'Sin web'}</span>
                </span>
                <span className={`tag status-${l.status.replace(' ', '-')}`}>{l.status}</span>
              </button>
            </li>
          ))}
          {!leads.length && <li className="empty">Todavía no hay negocios. Buscá por rubro y ciudad, o agregá uno a mano.</li>}
        </ul>
        <div className="detail">
          {selected && <button className="back-btn" onClick={closeDetail}>← Volver a la lista</button>}
          {selected ? <LeadDetail key={selected.id} lead={selected} onUpdate={load} ai={status?.ai} /> : <p className="empty">Elegí un negocio para ver la auditoría y escribir la propuesta.</p>}
        </div>
      </div>
    </section>
  );
}

function LeadDetail({ lead, onUpdate, ai }) {
  const audit = lead.audit || {};
  const ps = audit.facts?.pagespeed;
  const p = lead.proposal;
  const [notes, setNotes] = useState(lead.notes || '');
  const [busy, setBusy] = useState('');
  const [msg, setMsg] = useState('');

  const act = async (label, fn) => {
    setBusy(label); setMsg('');
    try { await fn(); onUpdate(); } catch (e) { setMsg(e.message); } finally { setBusy(''); }
  };
  const copy = (text) => copyText(text).then(() => setMsg('Copiado.')).catch(() => setMsg('No pude copiar: mantené apretado el texto para copiarlo.'));

  return (
    <article className="sheet">
      <header className="sheet-head">
        <div className={`dial dial-${tone(lead.opportunity)}`}>
          <span className="dial-num">{lead.opportunity ?? '–'}</span>
          <span className="dial-label">oportunidad</span>
        </div>
        <div>
          <h2>{lead.name}</h2>
          <p className="meta">{lead.address}</p>
          <p className="meta">
            {lead.website ? <a href={lead.website} target="_blank" rel="noreferrer noopener">Ver su web</a> : 'No tiene web'}
            {lead.maps_url && <> / <a href={lead.maps_url} target="_blank" rel="noreferrer noopener">{lead.maps_url.includes('openstreetmap') ? 'Ver en el mapa' : 'Google Maps'}</a></>}
            {!lead.website && <> / <a href={`https://www.google.com/search?q=${enc(`${lead.name} ${lead.address || ''}`)}`} target="_blank" rel="noreferrer noopener">Buscarlo en Google</a></>}
            {lead.rating != null && ` / ${lead.rating} estrellas (${lead.reviews} reseñas)`}
            {lead.phone && ` / ${lead.phone}`}
          </p>
        </div>
      </header>

      <h3>Lo que encontró la auditoría</h3>
      <ul className="gaps">{(audit.findings || ['Sin auditar todavía.']).map((f, i) => <li key={i}>{f}</li>)}</ul>
      {ps && (
        <dl className="facts">
          <div><dt>Velocidad en celular</dt><dd>{ps.performance ?? '–'}/100</dd></div>
          <div><dt>SEO</dt><dd>{ps.seo ?? '–'}/100</dd></div>
          <div><dt>Accesibilidad</dt><dd>{ps.accessibility ?? '–'}/100</dd></div>
          <div><dt>Plataforma</dt><dd>{audit.facts.platform || 'No detectada'}</dd></div>
        </dl>
      )}

      <div className="actions">
        <button className="btn primary" disabled={!ai || busy} onClick={() => act('p', () => api.post(`/api/leads/${enc(lead.id)}/proposal`))}>{busy === 'p' ? 'Escribiendo…' : p ? 'Escribir otra propuesta' : 'Escribir propuesta'}</button>
        <button className="btn ghost" disabled={busy} onClick={() => act('a', () => api.post(`/api/leads/${enc(lead.id)}/audit`))}>{busy === 'a' ? 'Auditando…' : 'Auditar de nuevo'}</button>
      </div>
      {msg && <p className="note" role="status">{msg}</p>}

      {p && (
        <div className="proposal">
          <h3>Borrador de mail</h3>
          <p className="subject">{p.asunto}</p>
          <pre className="draft">{p.mensaje}</pre>
          <button className="btn small" onClick={() => copy(`${p.asunto}\n\n${p.mensaje}`)}>Copiar mail</button>
          <h3>Versión para WhatsApp o Instagram</h3>
          <pre className="draft">{p.mensaje_whatsapp}</pre>
          <button className="btn small" onClick={() => copy(p.mensaje_whatsapp)}>Copiar mensaje</button>
          <div className="two">
            <div><h3>Mejoras para proponerle</h3><ul className="ticks">{p.mejoras.map((m, i) => <li key={i}>{m}</li>)}</ul></div>
            <div><h3>Ideas para el boceto</h3><ul>{p.brief_rediseno.map((m, i) => <li key={i}>{m}</li>)}</ul></div>
          </div>
          <p className="hint">Mandalo vos, de a uno y revisándolo antes. Nada de envíos masivos.</p>
        </div>
      )}

      <div className="status-bar" role="group" aria-label="Estado del negocio">
        {STATUSES.map((s) => (
          <button key={s} className={`chip ${lead.status === s ? 'is-on' : ''}`} onClick={() => act('st', () => api.patch(`/api/leads/${enc(lead.id)}`, { status: s }))}>{s}</button>
        ))}
      </div>
      <label className="block">Notas
        <textarea rows="3" value={notes} onChange={(e) => setNotes(e.target.value)} onBlur={() => notes !== (lead.notes || '') && act('n', () => api.patch(`/api/leads/${enc(lead.id)}`, { notes }))} placeholder="Ej.: le escribí por Instagram el 20/12" />
      </label>
    </article>
  );
}

function ManualLead({ onDone }) {
  const [f, setF] = useState({ name: '', website: '', address: '' });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const submit = async (e) => {
    e.preventDefault(); setBusy(true); setErr('');
    try { onDone(await api.post('/api/leads/manual', f)); } catch (x) { setErr(x.message); } finally { setBusy(false); }
  };
  return (
    <form className="panel" onSubmit={submit}>
      <div className="grid2">
        <label>Nombre del negocio<input required value={f.name} onChange={set('name')} placeholder="Muy Chulas" /></label>
        <label>Web<input type="url" value={f.website} onChange={set('website')} placeholder="https:// (vacío si no tiene)" /></label>
        <label>Dirección o ciudad<input value={f.address} onChange={set('address')} /></label>
      </div>
      {err && <p className="error" role="alert">{err}</p>}
      <button className="btn primary" disabled={busy}>{busy ? 'Auditando…' : 'Guardar y auditar'}</button>
    </form>
  );
}

// En el celular por Wi-Fi (http) el portapapeles moderno no está disponible: se usa el método viejo.
function copyText(text) {
  if (navigator.clipboard && window.isSecureContext) return navigator.clipboard.writeText(text);
  return new Promise((resolve, reject) => {
    const t = document.createElement('textarea');
    t.value = text; t.setAttribute('readonly', ''); t.style.position = 'fixed'; t.style.opacity = '0';
    document.body.appendChild(t); t.select(); t.setSelectionRange(0, text.length);
    const ok = document.execCommand('copy');
    t.remove();
    ok ? resolve() : reject(new Error('copy'));
  });
}
