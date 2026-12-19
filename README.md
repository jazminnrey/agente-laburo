# Laburo Agent

Agente personal que hace dos cosas:

1. **Busca laburo por vos.** Todos los días junta avisos de varias plataformas, descarta los que piden seniority alta, y con la IA de Claude te dice de qué va cada uno, cuánto encaja con tu perfil (de 0 a 100), qué cumplís, qué te falta y qué palabras clave busca el ATS. Con un clic te arma un **CV en PDF adaptado a ese aviso**, sin inventar nada que no esté en tu perfil.
2. **Busca clientes para tu agencia web.** Encuentra negocios en Google Maps (por ejemplo, tiendas de ropa en Córdoba), **audita su web** (si es lenta en el celu, si no tiene HTTPS, si no tiene tienda online, si ni siquiera tiene web) y te escribe un **borrador de propuesta** personalizado para mandar vos, uno por uno.

Todo se ve en un dashboard web que corre en tu compu.

![Stack](https://img.shields.io/badge/stack-Node.js%20·%20Express%20·%20SQLite%20·%20React%20·%20Claude%20API-14273d)

---

## Qué necesitás

- **Node.js 22.13 o más nuevo** (`node -v` para ver tu versión; se baja de nodejs.org). No hace falta Visual Studio ni compilar nada: la base de datos es la que trae Node.
- **Una API key de Claude** (paga por uso). Se saca en https://console.anthropic.com → *API Keys*. Cargale un saldo chico para empezar.
- **Opcional: una clave de Google Cloud** para la parte de clientes (ver más abajo).

## Instalación (una sola vez)

```bash
cd laburo-agent
npm run setup          # instala todo y compila el dashboard
cp .env.example .env   # en Windows (PowerShell): Copy-Item .env.example .env
```

Abrí el archivo `.env` y pegá tu clave en `ANTHROPIC_API_KEY=`.

## Usarlo

```bash
npm start
```

Abrí **http://localhost:3001** en el navegador.

- **Empleos → Buscar avisos ahora** trae avisos nuevos. Después tocá cualquier aviso para ver el análisis y **Armar CV para este aviso**.
- **Empleos → Cargar un aviso a mano**: para LinkedIn, Bumeran, Indeed o cualquier otro sitio. Copiás el texto del aviso, lo pegás y el agente lo analiza igual.
- **Mi perfil**: es la única fuente de verdad. El agente nunca pone en un CV algo que no esté acá. Si aprendés algo nuevo, agregalo y los próximos CVs lo van a usar.
- **Configuración**: palabras clave, búsquedas de Computrabajo, fuentes activas y límites de gasto.

Mientras el agente esté prendido, busca solo todos los días a las 8:00 (se cambia con `CRON_SCHEDULE` en el `.env`).

### Si la instalación falla en Windows

- Si ves `EPERM: operation not permitted`, suele ser el antivirus o OneDrive bloqueando la carpeta. Cerrá VS Code y cualquier terminal abierta en la carpeta, borrá `node_modules` y `client\node_modules`, y corré `npm run setup` de nuevo. Si sigue, mové la carpeta fuera de `Descargas` (por ejemplo a `C:\proyectos\laburo-agent`).
- En PowerShell, para copiar el archivo de claves: `Copy-Item .env.example .env`.

### Modo desarrollo (si vas a tocar el código)

```bash
npm run dev
```

Levanta la API con recarga automática y el dashboard en http://localhost:5173.

---

## Usarlo desde el celular (como app)

El agente sigue corriendo en tu compu; el celular lo abre por el Wi-Fi de tu casa y lo podés dejar en la pantalla de inicio como cualquier app.

1. Agregá esta línea al `.env` y volvé a prender el agente (`npm start`):
   ```
   ACCESO_CELULAR=si
   ```
2. La primera vez, Windows pregunta si dejás que Node.js use la red: aceptá **solo para redes privadas**. (Tu Wi-Fi de casa tiene que estar marcado como red privada en Windows.)
3. En la consola y en **Configuración → Usar desde el celular** aparece un **QR**. Con el celular en el mismo Wi-Fi, escanealo con la cámara y listo: entra solo.
   Si no podés escanear, abrí la dirección que aparece ahí (algo como `http://192.168.0.15:3001`) y escribí el código de acceso.
4. Para tenerla como app:
   - **iPhone (Safari):** Compartir → *Agregar a inicio*.
   - **Android (Chrome):** menú ⋮ → *Agregar a la pantalla principal*.

En el celular tenés todo: la lista de avisos con el puntaje, el detalle, armar y descargar el CV, cambiar estados y notas, los clientes y copiar las propuestas para mandarlas por WhatsApp.

**Seguridad:** sin `ACCESO_CELULAR` el agente sigue escuchando solo en tu compu, como antes. Con el acceso prendido, cualquier aparato que no sea tu compu necesita el código (se guarda en `data/codigo-celular.txt`, fuera de Git). Después de 8 códigos mal puestos esa dirección queda bloqueada 15 minutos. Si perdés el celular, borrá `data/codigo-celular.txt` y reiniciá el agente: se genera un código nuevo y todos los celulares tienen que volver a entrar. Usalo solo en redes de confianza (tu casa), no en el Wi-Fi de un bar.

### Desde cualquier lado (opcional, con Tailscale)

Para usarlo fuera de casa sin abrir puertos del router, instalá [Tailscale](https://tailscale.com) (gratis para uso personal) en la compu y en el celular, con la misma cuenta. Con `ACCESO_CELULAR=si` en el `.env`, corré en la compu:

```bash
tailscale serve --bg 3001
```

Te da una dirección `https://nombre-de-tu-compu.xxxx.ts.net` que solo abren tus aparatos de Tailscale. Como es https, en Android queda instalada como app completa. La compu igual tiene que estar prendida con el agente corriendo.

## Subirlo a internet (gratis, para usarlo sin tu compu)

Así queda en una dirección propia (algo como `https://laburo-agent.onrender.com`) que abrís desde el celu o cualquier compu, con tu código de acceso. Usa tres servicios gratis:

- **Render** corre la app. En el plan gratis se duerme si nadie la usa por 15 minutos; al abrirla de nuevo tarda cerca de un minuto en despertar.
- **Turso** guarda los datos (avisos, clientes, perfil y CVs). Render gratis borra sus archivos cada vez que se duerme, por eso los datos van aparte.
- **GitHub Actions** la despierta todos los días a las 8:00 y le pide que busque avisos.

Lo único que se paga es lo mismo de siempre: el uso de la API de Claude.

### 1. Base de datos en Turso

1. Entrá a https://turso.tech y creá una cuenta (podés entrar con GitHub; no pide tarjeta).
2. Creá una base de datos (por ejemplo `laburo`), en la región más cercana a Estados Unidos este.
3. Copiá su **URL** (empieza con `libsql://`) y creá un **token** de acceso. Guardá los dos: van en el paso 2.

### 2. La app en Render

1. Entrá a https://render.com y creá una cuenta con tu GitHub.
2. **New → Blueprint** y elegí el repo `agente-laburo`. Render lee el archivo `render.yaml` y arma todo solo.
3. Te pide estas variables:
   - `CODIGO_CELULAR`: inventá una contraseña de al menos 12 letras o números (no importan mayúsculas ni guiones). Es lo que vas a escribir para entrar.
   - `TURSO_DATABASE_URL` y `TURSO_AUTH_TOKEN`: los del paso 1.
   - `ANTHROPIC_API_KEY`: tu clave de Claude.
   - `GOOGLE_API_KEY`: opcional, para buscar clientes en Google Maps.
4. Tocá **Apply**. A los pocos minutos aparece la dirección de tu app arriba a la izquierda.

### 3. La búsqueda diaria (GitHub)

En GitHub, en tu repo: **Settings → Secrets and variables → Actions → New repository secret**, y creá dos:

- `AGENTE_URL`: la dirección de Render (por ejemplo `https://laburo-agent.onrender.com`).
- `CODIGO_CELULAR`: el mismo código del paso 2.

Para probarla ya: pestaña **Actions → Búsqueda diaria → Run workflow**. Ojo: GitHub pausa las tareas programadas si el repo pasa 60 días sin cambios; si pasa, te manda un mail y la reactivás con un clic.

### 4. En el celu

Abrí la dirección de Render, escribí el código y agregala a la pantalla de inicio (iPhone: Compartir → *Agregar a inicio*; Android: menú ⋮ → *Instalar app* o *Agregar a la pantalla principal*). Como es https, queda como una app más.

### Pasar los datos que ya tenés en la compu (opcional)

Poné `TURSO_DATABASE_URL` y `TURSO_AUTH_TOKEN` en tu `.env` y corré `npm run subir-a-turso`. Copia avisos, clientes, perfil y CVs sin borrar nada. Después sacá esas dos líneas del `.env` si querés que la compu siga usando su propia base.

## De dónde saca los avisos

| Fuente | Cómo | Qué trae |
|---|---|---|
| GetOnBoard | API pública oficial | Tech en Latinoamérica, mucho remoto |
| Remotive | API pública oficial | Remotos internacionales |
| RemoteOK | API pública oficial | Remotos internacionales |
| Computrabajo | Apagado: bloquea los programas (error 403). Sus avisos llegan por la bandeja | Argentina (Córdoba y resto) |
| LinkedIn, Bumeran, Indeed, ZonaJobs | **Bandeja de entrada** (tarea programada de Claude) o a mano | Lo que veas ahí |

¿Por qué LinkedIn y Bumeran van a mano? Porque sus condiciones de uso prohíben que un programa lea sus avisos, y si lo detectan te pueden bloquear la cuenta. Un truco útil: activá las alertas de empleo de LinkedIn y Bumeran por mail y pegá en el agente los avisos que te interesen.

## Bandeja de entrada (para la tarea programada de Claude)

El agente revisa cada minuto la carpeta `data/inbox/`. Cualquier archivo `.json` que aparezca ahí se importa, se analiza y después se mueve a `data/inbox/procesados/` (o a `data/inbox/con-errores/` si tenía un problema). Así, una tarea programada de Claude puede buscar en LinkedIn, Bumeran o Indeed desde tu navegador y dejarle los avisos al agente, sin que el agente entre a esos sitios.

Formato del archivo:

```json
{
  "avisos": [
    {
      "fuente": "linkedin",
      "titulo": "Junior QA Analyst",
      "empresa": "Empresa",
      "ubicacion": "Córdoba (híbrido)",
      "link": "https://www.linkedin.com/jobs/view/...",
      "descripcion": "Texto completo del aviso"
    }
  ]
}
```

Los mismos avisos también se pueden mandar directo a la API con `POST http://localhost:3001/api/inbox` y ese mismo cuerpo JSON. Así los entrega la tarea programada de Claude cuando el agente está prendido.

`fuente` puede ser `linkedin`, `bumeran`, `zonajobs`, `indeed`, `computrabajo`, `getonboard`, `glassdoor` u `otra`. `titulo` y `descripcion` son obligatorios. Los avisos repetidos se ignoran.

Computrabajo no tiene API y bloquea a los programas que leen sus páginas (responde error 403), así que viene apagado. El código queda en `server/jobs/sources/computrabajo.js` por si algún día lo permiten; mientras tanto, sus avisos entran por la bandeja de entrada.

Las fuentes remotas (GetOnBoard, Remotive, RemoteOK) solo guardan avisos abiertos a gente de Argentina: remotos desde cualquier país, de Latinoamérica o con oficina en Argentina.

## La parte de clientes (agencia)

**Sin clave de Google, busca gratis en OpenStreetMap.** Escribí rubro y ciudad (por ejemplo, "peluquería en Villa María, Córdoba") y trae los negocios de ese rubro en esa ciudad, primero los que no tienen web cargada. Tiene menos negocios que Google Maps y casi nunca teléfono o reseñas; antes de escribirle a uno "sin web", fijate en Google o Instagram si tiene. Si cargás una clave de Google (abajo), pasa a usar Google Maps.


Necesita una clave de Google Cloud:

1. Entrá a https://console.cloud.google.com y creá un proyecto.
2. En *APIs y servicios → Biblioteca*, habilitá **Places API (New)** y **PageSpeed Insights API**.
3. En *Credenciales*, creá una **clave de API** y restringila a esas dos APIs.
4. Pegala en `GOOGLE_API_KEY=` en el `.env`.

Google pide una tarjeta para activar la facturación, pero da un crédito mensual gratis que alcanza de sobra para este uso. Igual, la búsqueda de clientes **no corre sola**: solo cuando tocás el botón, para que controles el gasto.

Sin clave de Google igual podés usar **Agregar un negocio a mano** (nombre y web): la auditoría propia funciona sin clave, y PageSpeed también funciona sin clave aunque con menos cupo.

**Sobre el contacto con negocios:** el agente solo escribe borradores. Mandalos vos, de a uno, revisándolos antes. Escribirle a un negocio sobre su web está bien; mandar el mismo mensaje a cientos es spam (y te puede costar el dominio o la cuenta). Si un negocio te pide que no lo contactes más, marcalo como descartado. Guardá solo datos de contacto comerciales y públicos (Ley 25.326 de Protección de Datos Personales en Argentina; si algún día escribís a negocios de Europa, rige el GDPR).

## Cuánto cuesta

- Puntuar avisos usa el modelo rápido (Haiku): unos centavos de dólar por día con los límites por defecto (40 avisos por búsqueda).
- Cada CV y cada propuesta usa el modelo más fuerte (Sonnet): también centavos cada uno.
- Mirá tu consumo real en console.anthropic.com → *Usage*. Bajá `maxAnalyzePerRun` en Configuración si querés gastar menos.

## Cómo está armado

```
laburo-agent/
├── server/
│   ├── index.js              API (Express) + tarea diaria (node-cron)
│   ├── db.js                 Base SQLite en data/laburo.db
│   ├── mobile.js             Acceso desde el celular (código, QR, red de casa)
│   ├── ai.js                 Cliente de la API de Claude con salida JSON estructurada
│   ├── jobs/
│   │   ├── sources/          Un archivo por plataforma (fácil de agregar más)
│   │   ├── pipeline.js       Buscar → deduplicar → filtrar → analizar
│   │   ├── inbox.js          Importa los avisos que llegan a data/inbox
│   │   ├── analyze.js        Puntaje con IA (o por palabras clave si no hay API key)
│   │   └── cv.js             CV adaptado + control anti-invención + PDF
│   └── leads/
│       ├── places.js         Google Places (Text Search)
│       ├── audit.js          Chequeos propios + PageSpeed Insights
│       └── proposal.js       Borrador de propuesta con IA
├── client/                   Dashboard en React + Vite (también app instalable en el celular)
└── data/                     Tu perfil, la base y los CVs (no se sube a GitHub)
```

Decisiones que vale la pena contar en una entrevista:

- **Salida estructurada**: la IA responde siempre con un JSON que cumple un esquema, así el dashboard nunca recibe texto suelto.
- **Control anti-invención**: después de que la IA arma el CV, el código descarta cualquier habilidad que no esté en tu perfil, y el dashboard te avisa cuáles sacó.
- **Gasto acotado**: filtro por título antes de llamar a la IA, deduplicación entre fuentes y un máximo de avisos por corrida.
- **Seguridad básica**: el servidor solo escucha en `127.0.0.1` (salvo que prendas el acceso desde el celular, que pide código y rechaza nombres de host desconocidos), las claves viven en `.env` (fuera de Git), la auditoría se niega a abrir direcciones locales o de red privada, y la descarga de CVs no permite salir de su carpeta.

## Subirlo a GitHub como proyecto de portfolio

El `.gitignore` ya deja afuera `.env` y `data/` (tu perfil con tus datos personales, la base y los CVs). En GitHub queda `server/profile.example.json`, un perfil de ejemplo sin tus datos. Antes del primer `git push`, corré `git status` y fijate que no aparezcan ni `.env` ni `data/`.

## Ideas para seguir

- Leer automáticamente las alertas de LinkedIn y Bumeran que te llegan al mail (con la API de Gmail).
- Avisarte por Telegram cuando aparezca un aviso con más de 80 de encaje.
- Generar el boceto del rediseño de cada negocio como una página HTML.
