import { useEffect, useState, useCallback } from 'react';
import { api } from './api.js';
import { icons } from './Icons.jsx';
import Jobs from './views/Jobs.jsx';
import Leads from './views/Leads.jsx';
import Profile from './views/Profile.jsx';
import Settings from './views/Settings.jsx';
import Login from './views/Login.jsx';

const VIEWS = [
  ['empleos', 'Empleos', 'Empleos'],
  ['clientes', 'Clientes', 'Clientes'],
  ['perfil', 'Mi perfil', 'Perfil'],
  ['config', 'Configuración', 'Ajustes'],
];

export default function App() {
  // null = todavía no sé; true = puede usar la app; false = hay que pedir el código (celular);
  // 'offline' = no contesta el agente (compu apagada u otra red).
  const [access, setAccess] = useState(null);
  const [cloud, setCloud] = useState(false);
  const check = useCallback(() => {
    setAccess(null);
    fetch('/api/session').then((r) => r.json()).then((s) => { setCloud(Boolean(s.cloud)); setAccess(Boolean(s.ok)); }).catch(() => setAccess('offline'));
  }, []);

  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const codigo = params.get('codigo');
    if (codigo) {
      // Vino del QR: entra con el código y lo saca de la dirección para que no quede a la vista.
      history.replaceState(null, '', location.pathname);
      api.post('/api/login', { codigo }).then(() => setAccess(true)).catch(check);
    } else {
      check();
    }
    const lost = () => setAccess(false);
    window.addEventListener('laburo:sin-acceso', lost);
    return () => window.removeEventListener('laburo:sin-acceso', lost);
  }, [check]);

  if (access === null) return <div className="splash" aria-busy="true"><span className="brand-mark" aria-hidden="true">L</span></div>;
  if (access !== true) return <Login cloud={cloud} offline={access === 'offline'} onRetry={check} onDone={() => setAccess(true)} />;
  return <Dashboard />;
}

function Dashboard() {
  const [view, setView] = useState('empleos');
  const [status, setStatus] = useState(null);

  const refreshStatus = useCallback(() => api.get('/api/status').then(setStatus).catch(() => setStatus(null)), []);
  useEffect(() => {
    refreshStatus();
    const t = setInterval(() => { if (!document.hidden) refreshStatus(); }, 4000);
    document.addEventListener('visibilitychange', refreshStatus);
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', refreshStatus); };
  }, [refreshStatus]);

  const go = (id) => { setView(id); window.scrollTo(0, 0); };
  const busy = status?.jobs.running || status?.leads.running;
  const step = status?.jobs.step || status?.leads.step;

  return (
    <div className="shell">
      <nav className="rail" aria-label="Secciones">
        <div className="brand">
          <span className="brand-mark" aria-hidden="true">L</span>
          <span>Laburo<br />{' '}Agent</span>
        </div>
        <div className="tabs">
          {VIEWS.map(([id, label, short]) => (
            <button key={id} className={`rail-link ${view === id ? 'is-on' : ''}`} onClick={() => go(id)} aria-current={view === id ? 'page' : undefined}>
              <span className="tab-icon">{icons[id]}</span>
              <span className="tab-label tab-long">{label}</span>
              <span className="tab-label tab-short">{short}</span>
            </button>
          ))}
        </div>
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
