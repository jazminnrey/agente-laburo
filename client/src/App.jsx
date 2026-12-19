import { useEffect, useState, useCallback } from 'react';
import { api } from './api.js';
import Jobs from './views/Jobs.jsx';
import Leads from './views/Leads.jsx';
import Profile from './views/Profile.jsx';
import Settings from './views/Settings.jsx';

const VIEWS = [
  ['empleos', 'Empleos'],
  ['clientes', 'Clientes'],
  ['perfil', 'Mi perfil'],
  ['config', 'Configuración'],
];

export default function App() {
  const [view, setView] = useState('empleos');
  const [status, setStatus] = useState(null);

  const refreshStatus = useCallback(() => api.get('/api/status').then(setStatus).catch(() => setStatus(null)), []);
  useEffect(() => {
    refreshStatus();
    const t = setInterval(refreshStatus, 4000);
    return () => clearInterval(t);
  }, [refreshStatus]);

  const busy = status?.jobs.running || status?.leads.running;
  const step = status?.jobs.step || status?.leads.step;

  return (
    <div className="shell">
      <nav className="rail" aria-label="Secciones">
        <div className="brand">
          <span className="brand-mark" aria-hidden="true">L</span>
          <span>Laburo<br />Agent</span>
        </div>
        {VIEWS.map(([id, label]) => (
          <button key={id} className={`rail-link ${view === id ? 'is-on' : ''}`} onClick={() => setView(id)} aria-current={view === id ? 'page' : undefined}>
            {label}
          </button>
        ))}
        <div className="rail-foot">
          {status && !status.ai && <p className="warn">Sin API key de Claude: el puntaje es por palabras clave y no se arman CVs.</p>}
          {busy && <p className="busy" role="status"><span className="pulse" aria-hidden="true" />{step || 'Trabajando…'}</p>}
        </div>
      </nav>
      <main className="stage">
        {view === 'empleos' && <Jobs status={status} onChange={refreshStatus} />}
        {view === 'clientes' && <Leads status={status} onChange={refreshStatus} />}
        {view === 'perfil' && <Profile />}
        {view === 'config' && <Settings status={status} />}
      </main>
    </div>
  );
}
