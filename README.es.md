# 🚀 Repos Contribution Sync

[![Release](https://img.shields.io/github/v/release/bracodev/repos-contribution-sync?style=flat-square&logo=github)](https://github.com/bracodev/repos-contribution-sync/releases/latest)
[![CI](https://img.shields.io/github/actions/workflow/status/bracodev/repos-contribution-sync/ci.yml?branch=main&style=flat-square&logo=githubactions&label=tests)](https://github.com/bracodev/repos-contribution-sync/actions/workflows/ci.yml)
[![Node.js](https://img.shields.io/badge/node-%3E%3D22.13.0-339933?style=flat-square&logo=nodedotjs&logoColor=white)](https://nodejs.org/)
[![SQLite](https://img.shields.io/badge/sqlite-node%3Asqlite-003B57?style=flat-square&logo=sqlite&logoColor=white)](https://nodejs.org/api/sqlite.html)
[![Licencia: MIT](https://img.shields.io/github/license/bracodev/repos-contribution-sync?style=flat-square)](LICENSE)

🌐 **Idioma:** [English](README.md) · Español

Sincronizador incremental en Node.js (ESM) que refleja tu actividad de contribuciones de GitLab en un repositorio espejo privado de GitHub mediante bitácoras Markdown sanitizadas organizadas por año y mes bajo `gitlab-contributions/`.

Bitbucket permanece deshabilitado por defecto (`BITBUCKET_ENABLED=false`) sin eliminar `src/fetchers/bitbucket.fetcher.mjs` ni sus pruebas unitarias.

## ✨ Qué hace

En lugar de crear commits vacíos (`0 files changed`) o exponer URLs de repositorios privados, esta herramienta:

1. Consulta los eventos de la API v4 de GitLab una sola vez y guarda en caché metadatos sanitizados (Opción A: sin nombres de repositorios privados, URLs ni títulos de commits).
2. Expande los eventos en entradas secuenciales dentro de una base de datos nativa `node:sqlite` (`sync-control.sqlite`).
3. Agrega una fila Markdown pura por entrada en `gitlab-contributions/YYYY/MM-month/README.md` (o divide los meses con más de `200` entradas en un índice `README.md` más `week-01.md`..`week-05.md`).
4. Crea un commit fechado por cada entrada y ejecuta un único `git push` fast-forward por lote para conservar el historial previo del espejo.

## 📋 Requisitos

- **Node.js 22.13.0+** (probado con Node.js v26.15.0 ESM) con soporte nativo para `node:test` y `node:sqlite` (`DatabaseSync`).
- **Git** instalado con acceso SSH no interactivo hacia el repositorio espejo.
- **`bash`** (y `gh` CLI opcional para flujo de Pull Requests).
- **`dotenv`** (`^17.2.3`).

## 🛠️ Preparación, carpetas y permisos

Instala dependencias, crea los directorios locales y otorga permisos de ejecución al runner y a los scripts:

```bash
npm install
mkdir -p .state
chmod +x bin/sync scripts/create-sandbox.sh scripts/destroy-sandbox.sh scripts/remote-sandbox.sh
```

Si `MIRROR_STATE_DIR` o `MIRROR_REPO_PATH` viven fuera del proyecto, créalos con propietario igual a tu usuario actual:

```bash
mkdir -p /ruta/al/repo-espejo /ruta/al/estado
chown -R "$(id -u):$(id -g)" /ruta/al/estado
```

Si las pruebas de sandbox fallan con `mkdir: Permission denied`, revisa el ancestro existente más cercano y corrige el propietario si fue creado antes con `sudo`:

```bash
stat -c "%U:%G %a %n" /tmp /tmp/gitlab-sync-sandbox 2>/dev/null
sudo chown -R "$(id -u):$(id -g)" /tmp/gitlab-sync-sandbox
```

## 🪞 Configuración del repositorio espejo

Clona tu repositorio espejo privado existente (recomendado para conservar commits previos):

```bash
git clone git@github.com:tu-usuario/gitlab-activity-mirror.git /ruta/al/repo-espejo
```

O inicializa un repositorio espejo nuevo en `MIRROR_REPO_PATH`:

```bash
mkdir -p /ruta/al/repo-espejo
cd /ruta/al/repo-espejo
git init -b main
git remote add origin git@github.com:tu-usuario/gitlab-activity-mirror.git
git config user.name "Tu Nombre"
git config user.email "tu@correo.com"
echo "# Activity Mirror" > README.md
git add README.md
git commit -m "chore: init mirror"
git push -u origin main
```

Mantén el repositorio espejo como **Private** y activa **Include private contributions on my profile** en GitHub. Usa un correo verificado en GitHub en `MIRROR_AUTHOR_EMAIL`.

### 🔑 Key SSH sin contraseña para Cron

Si tu `~/.ssh/id_rsa` por defecto solicita passphrase, `cron` no podrá hacer `push` de forma automática. Configura una key SSH dedicada sin contraseña únicamente para el repositorio espejo (recomendado como **Deploy Key** en GitHub con **Allow write access**):

```bash
chmod 600 ~/.ssh/tu_key_sin_clave
git -C /ruta/al/repo-espejo config core.sshCommand "ssh -i /home/tu-usuario/.ssh/tu_key_sin_clave -o IdentitiesOnly=yes -o BatchMode=yes"
env -i HOME="$HOME" PATH=/usr/bin:/bin git -C /ruta/al/repo-espejo ls-remote origin main
env -i HOME="$HOME" PATH=/usr/bin:/bin git -C /ruta/al/repo-espejo push --dry-run origin main
```

Ambos comandos deben responder sin pedir passphrase.

## ⚙️ Configuración (`.env`)

Crea un archivo `.env` en la raíz del proyecto (cargado por `src/config/sync.config.mjs`):

```env
MIRROR_REPO_PATH=/ruta/al/repo-espejo
MIRROR_STATE_DIR=/ruta/al/estado
MIRROR_AUTHOR_NAME=tu_nombre
MIRROR_AUTHOR_EMAIL=tu@correo.com
MIRROR_LOGS_ROOT=gitlab-contributions
MIRROR_MONTH_SPLIT_THRESHOLD=200

GITHUB_REMOTE_URL=git@github.com:tu-usuario/gitlab-activity-mirror.git
GITHUB_TARGET_BRANCH=main

GITLAB_USERNAME=tu_usuario_gitlab
GITLAB_TOKEN=tu_token_gitlab
GITLAB_BASE_URL=[https://gitlab.com/api/v4](https://gitlab.com/api/v4)
GITLAB_TIME_ZONE=America/Caracas

SYNC_BATCH_SIZE=15
SYNC_JITTER_MIN_MINUTES=10
SYNC_JITTER_MAX_MINUTES=30
GIT_SYNC_QUIET=1

BITBUCKET_ENABLED=false
BITBUCKET_USERNAME=tu_usuario_bitbucket
BITBUCKET_WORKSPACE=tu_workspace_bitbucket
BITBUCKET_TOKEN=tu_token_bitbucket
```

Variables opcionales de rutas y cronograma:

- `GITLAB_CACHE_FILE` (default: `<MIRROR_STATE_DIR>/gitlab-events-cache.json`)
- `SYNC_CONTROL_DB_PATH` (default: `<MIRROR_STATE_DIR>/sync-control.sqlite`)
- `SYNC_CONTROL_EXPORT_PATH` (default: `<MIRROR_STATE_DIR>/sync-control-summary.json`)
- `SYNC_SCHEDULE_EXPORT_PATH` (default: `<MIRROR_STATE_DIR>/gitlab-schedule.json`)
- `SYNC_ACTIVE_START_HOUR` / `SYNC_ACTIVE_END_HOUR` (ventana horaria opcional para `--plan`; omitir para 24/7)
- `RUN_REMOTE_SANDBOX_TEST=1` (habilita la prueba opt-in remota `tests/sandbox.remote.test.mjs`)

Las pruebas automatizadas se ejecutan siempre con `DOTENV_CONFIG_PATH=/dev/null` para ignorar `.env`.

Para pruebas aisladas locales o remotas, configura `.env.sandbox` con **rutas absolutas literales** (sin interpolar `${SANDBOX_ROOT}` dentro del archivo):

```env
SANDBOX_ROOT=/tmp/gitlab-sync-sandbox
SANDBOX_BARE_REMOTE=/tmp/gitlab-sync-sandbox/remote.git
MIRROR_REPO_PATH=/tmp/gitlab-sync-sandbox/mirror
MIRROR_STATE_DIR=/tmp/gitlab-sync-sandbox/state
GITHUB_TARGET_BRANCH=main
MIRROR_AUTHOR_NAME=tu_nombre
MIRROR_AUTHOR_EMAIL=tu@correo.com
```

## 🗂️ Estructura de bitácoras en el espejo (Opción A)

El `README.md` raíz del espejo permanece fijo. Todas las entradas nuevas viven bajo `gitlab-contributions/`:

```text
gitlab-contributions/
├── 2017/
│   └── 09-september/
│       └── README.md
└── 2026/
    └── 07-july/
        ├── README.md
        ├── week-01.md
        ├── week-02.md
        ├── week-03.md
        ├── week-04.md
        └── week-05.md
```

- Prefijo numérico en los meses (`01-january`..`12-december`) para orden cronológico en GitHub.
- Semanas acotadas al mes: `week-01` (días 01–07), `week-02` (08–14), `week-03` (15–21), `week-04` (22–28) y `week-05` (29–31).
- Cada fila guarda solo metadatos sanitizados: timestamp UTC, ID del evento, hash corto del proyecto (`project-<hash>`), acción, referencia genérica/hasheada y parte (`1/N`).

## 💻 Uso y scripts de npm

```bash
npm run test                       # Suite completa node:test (DOTENV_CONFIG_PATH=/dev/null)
npm run test:sandbox               # Ciclo de vida de scripts de sandbox con .env.sandbox
npm run test:dry-run               # Pruebas unitarias de GitLabCalendarSync
npm run sync:dry-run               # Simulación de proveedores habilitados
npm run sync:dry-run:gitlab        # Dry run de GitLab (usa caché local si existe)
npm run sync:dry-run:bitbucket     # Imprime SKIPPED mientras BITBUCKET_ENABLED=false
npm run inspect:gitlab-events      # Inspecciona eventos sanitizados y estado del caché
npm run sync:gitlab:refresh        # Recarga caché desde API v4 y muestra layout mensual
npm run sync:gitlab:plan           # Carga SQLite y exporta cronograma JSON
npm run sync:gitlab:status         # Muestra avance en SQLite y corridas recientes
npm run sync:gitlab:batch:dry-run  # Vista previa del siguiente lote sin tocar Git ni SQLite
npm run sync:gitlab:batch          # Ejecuta siguiente lote y hace push fast-forward
npm run sync:gitlab:cron           # Ejecuta ./bin/sync con lockfile y jitter 10-30 min
npm run sync:gitlab:export-control # Exporta sync-control-summary.json
```

Opciones útiles para `node src/index.mjs gitlab`:

- `--refresh`: vuelve a consultar la API v4 de GitLab y actualiza el caché local.
- `--since <YYYY-MM-DD>` / `--until <YYYY-MM-DD>`: filtra el rango para planificar o ejecutar lotes.
- `--batch-size <n>`: define cuántas entradas procesar en el lote (ej. `--batch-size 3` para piloto).
- `--jitter-min <m>` / `--jitter-max <m>`: rango de espera aleatoria en minutos.
- `--active-hours <HH-HH|off>`: limita `--plan` a un horario local o `off` para 24/7.
- `--respect-schedule`: ejecuta solo entradas con `planned_run_at <= now`.
- `--no-push`: crea commits locales sin push (las entradas sí quedan marcadas como `synced` en SQLite).
- `--show-layout`: muestra qué meses usan `README.md` único y cuáles se dividen por semana.

## ⏰ Configuración de Cron (intervalos de 5–15 min, todo el día mientras el PC esté encendido)

`cron` corre con un entorno mínimo y no carga `nvm` ni `~/.bashrc`. Siempre:

1. Obtén la ruta absoluta de `node` con `command -v node`.
2. Define `PATH` al principio de `crontab` incluyendo el directorio de `node`.
3. Ejecuta `mkdir -p <MIRROR_STATE_DIR>` antes de redirigir `>> cron.log 2>&1` (si la carpeta no existe, el shell aborta en silencio antes de iniciar `./bin/sync`).

Con `*/10 * * * *` y `--jitter-min 0 --jitter-max 5` obtienes corridas sin solapamiento separadas entre **5 y 15 minutos** (promedio de 10 minutos) mientras el equipo esté encendido:

```cron
PATH=/ruta/al/bin/de/node:/usr/local/bin:/usr/bin:/bin
*/10 * * * * mkdir -p /ruta/al/estado && cd /ruta/al/proyecto && /ruta/al/bin/de/node/node ./bin/sync gitlab --sync-batch --jitter-min 0 --jitter-max 5 >> /ruta/al/estado/cron.log 2>&1
```

Monitorea los logs con:

```bash
tail -f /ruta/al/estado/cron.log
```

## 🗄️ Archivos de salida (dentro de `MIRROR_STATE_DIR`)

- `gitlab-events-cache.json` — Caché local sanitizado (Opción A).
- `sync-control.sqlite` — Base de datos principal SQLite (`sync_entries`, `sync_runs`, `sync_metadata`).
- `sync-control-summary.json` — Resumen JSON exportable del avance.
- `gitlab-schedule.json` — Resumen JSON del cronograma planeado por lotes.
- `gitlab-state.json` — Conteo sincronizado por fecha (`{ "counts": {} }`).
- `gitlab-progress.json` — Último cursor y contadores del lote.
- `sync.lock` — Lockfile atómico creado por `bin/sync` (flag `wx`) para evitar ejecuciones simultáneas.
- `cron.log` — Salida combinada stdout/stderr de las corridas de cron.

## 🧪 Pruebas y scripts de sandbox

```bash
npm run test
npm run test:sandbox
npm run test:dry-run
bash scripts/create-sandbox.sh .env.sandbox
bash scripts/destroy-sandbox.sh .env.sandbox
RUN_REMOTE_SANDBOX_TEST=1 DOTENV_CONFIG_PATH=/dev/null node --test tests/sandbox.remote.test.mjs
```

Nota: `tests/sandbox.lifecycle.test.mjs` elimina `SANDBOX_ROOT` en su hook `after()` usando `scripts/destroy-sandbox.sh`. Mantén `SANDBOX_ROOT` separado de tu directorio `prod`.

## 📁 Estructura del proyecto

```text
├── .github/
│   ├── ISSUE_TEMPLATE/
│   │   ├── bug_report.yml
│   │   ├── config.yml
│   │   └── feature_request.yml
│   ├── workflows/
│   │   └── ci.yml
│   └── pull_request_template.md
├── bin/
│   └── sync
├── scripts/
│   ├── create-sandbox.sh
│   ├── destroy-sandbox.sh
│   └── remote-sandbox.sh
├── src/
│   ├── config/
│   │   └── sync.config.mjs
│   ├── fetchers/
│   │   ├── bitbucket.fetcher.mjs
│   │   ├── gitlab-calendar.sync.mjs
│   │   └── gitlab.fetcher.mjs
│   ├── lib/
│   │   ├── git.commander.mjs
│   │   ├── mirror-log.writer.mjs
│   │   ├── schedule.planner.mjs
│   │   ├── state.manager.mjs
│   │   └── sync-control.store.mjs
│   └── index.mjs
├── tests/
│   ├── helpers/
│   │   ├── metrics.reporter.mjs
│   │   └── temp-git.helper.mjs
│   ├── README.md
│   ├── cli.smoke.test.mjs
│   ├── fetchers.test.mjs
│   ├── git.commander.test.mjs
│   ├── gitlab.calendar.sync.test.mjs
│   ├── mirror-log.writer.test.mjs
│   ├── sandbox.lifecycle.test.mjs
│   ├── sandbox.remote.test.mjs
│   ├── schedule.planner.test.mjs
│   ├── state.manager.test.mjs
│   └── sync-control.store.test.mjs
├── .env.sandbox
├── .gitignore
├── CODE_OF_CONDUCT.md
├── CONTRIBUTING.md
├── CONVENTIONS.md
├── LICENSE
├── package.json
├── README.es.md
├── README.md
└── SECURITY.md
```

## 🔀 Flujo Git y Pull Requests

Al hacer merge con `gh`, conserva la rama `test/unit-and-smoke-suite` y no utilices `--delete-branch`.

## 📄 Licencia y comunidad

[Licencia](LICENSE) · [Contribuciones](CONTRIBUTING.md) · [Código de conducta](CODE_OF_CONDUCT.md) · [Seguridad](SECURITY.md) · [Convenciones](CONVENTIONS.md)