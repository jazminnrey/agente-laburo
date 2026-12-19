// Configuración inicial. Todo esto se puede cambiar desde la pestaña "Configuración" del dashboard.
export const DEFAULT_SETTINGS = {
  // Palabras clave para las fuentes que aceptan búsqueda libre (GetOnBoard, Remotive, RemoteOK).
  keywords: [
    'analista funcional', 'functional analyst', 'business analyst', 'QA', 'tester',
    'junior developer', 'full stack', 'node', 'react', 'trainee', 'soporte',
  ],
  // Búsquedas de Computrabajo: "termino" y "ciudad" arman la URL /trabajo-de-{termino}-en-{ciudad}.
  computrabajo: [
    { termino: 'desarrollador', ciudad: 'cordoba' },
    { termino: 'programador', ciudad: 'cordoba' },
    { termino: 'analista funcional', ciudad: 'cordoba' },
    { termino: 'analista de sistemas', ciudad: 'cordoba' },
    { termino: 'tester qa', ciudad: 'cordoba' },
    { termino: 'soporte it', ciudad: 'cordoba' },
    { termino: 'pasante sistemas', ciudad: 'cordoba' },
    { termino: 'estudiante de sistemas', ciudad: 'cordoba' },
    { termino: 'programador part time', ciudad: '' },
  ],
  // Computrabajo bloquea las búsquedas automáticas (responde 403): viene apagado; sus avisos llegan por la bandeja.
  sources: { getonboard: true, remotive: true, remoteok: true, computrabajo: false },
  // Se descartan antes de gastar IA: títulos que piden seniority alta.
  excludeTitle: '\\b(senior|sr\\.?|ssr|semi ?senior|lead|l[ií]der|staff|principal|head|manager|gerente|jefe|director|architect|arquitecto)\\b',
  // Máximo de avisos que analiza la IA por corrida (controla el gasto).
  maxAnalyzePerRun: 40,
  // Máximo de páginas de detalle que abre en Computrabajo por corrida.
  maxComputrabajoDetails: 25,
  // Puntaje mínimo para que un aviso aparezca como "recomendado".
  minScore: 60,
  // Clientes para la agencia.
  leadQueries: ['tienda de ropa en Córdoba, Argentina', 'tienda de ropa en Villa María, Córdoba'],
  leadsPerQuery: 20,
};
