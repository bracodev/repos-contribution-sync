# Repos Contribution Sync

Sincroniza tu actividad de contribuciones de GitLab y Bitbucket a un repositorio Git local creando commits vacíos con las fechas correspondientes para reflejar tu historial en repositorios espejo (por ejemplo, en GitHub).

## Qué hace

Esta herramienta obtiene tu historial de contribuciones desde GitLab y/o Bitbucket y crea commits vacíos en un repositorio espejo con fechas que coinciden con tu actividad real.

Por ejemplo, si realizaste 5 contribuciones en GitLab el 8 de diciembre de 2024, la herramienta crea 5 commits vacíos fechados el 8 de diciembre de 2024 en el repositorio configurado en `MIRROR_REPO_PATH`.

## Inicio rápido

```bash
# Instalar dependencias
npm install

# Ejecutar sincronización unificada (GitLab + Bitbucket)
npm run start

# O ejecutar por proveedor
npm run sync:gitlab
npm run sync:bitbucket
npm run sync:all
```

## Uso

```bash
node src/index.mjs gitlab      # Sincronizar contribuciones de GitLab
node src/index.mjs bitbucket   # Sincronizar contribuciones de Bitbucket
node src/index.mjs all         # Sincronizar ambos proveedores
node bin/sync all              # Runner con lockfile atómico (apto para cron)
```

## Configuración

Crea un archivo `.env` en la raíz del proyecto (cargado por `src/config/sync.config.mjs`):

```env
MIRROR_REPO_PATH=/ruta/al/repo-espejo
MIRROR_STATE_DIR=.state
MIRROR_AUTHOR_NAME=tu_nombre
MIRROR_AUTHOR_EMAIL=tu@correo.com

GITHUB_REMOTE_URL=git@github.com:tu-usuario/repo-espejo.git
GITHUB_TARGET_BRANCH=main

GITLAB_USERNAME=tu_usuario_gitlab

BITBUCKET_USERNAME=tu_usuario_bitbucket
BITBUCKET_WORKSPACE=tu_workspace_bitbucket
BITBUCKET_TOKEN=tu_token_o_app_password
```

Para pruebas aisladas locales o remotas existe `.env.sandbox` (usado por `npm run sandbox:create`, `npm run sandbox:destroy`, `npm run sandbox:remote`, `npm run test:sandbox` y `npm run test:remote`).

### Variables de control y salida silenciosa

- `GIT_SYNC_QUIET=1` (o `MIRROR_QUIET=1`): silencia la salida de `git push` / `git fetch` en `GitCommander` y en los scripts de prueba para evitar ruido en consola.
- `RUN_REMOTE_SANDBOX_TEST=1`: habilita la prueba opt-in `tests/sandbox.remote.test.mjs` contra el repositorio remoto de pruebas configurado.

### Acceso SSH / GitHub

1. Configura tu clave SSH en GitHub o un token con alcance `repo` si usas HTTPS.
2. Usa el formato SSH en `GITHUB_REMOTE_URL`: `git@github.com:tu-usuario/repo-espejo.git`.

## Configuración del Repositorio Espejo

La herramienta espera un repositorio Git local válido en `MIRROR_REPO_PATH`:

```bash
mkdir -p /ruta/al/repo-espejo
cd /ruta/al/repo-espejo
git init -b main
git remote add origin git@github.com:tu-usuario/repo-espejo.git
git config user.name "Tu Nombre"
git config user.email "tu@correo.com"
echo "# Espejo" > README.md
git add README.md
git commit -m "chore: init mirror"
git push -u origin main
```

## Ejemplo de Cron Job

Para ejecutar diariamente a las 8:00 AM usando el runner con lockfile (`sync.lock`):

```bash
crontab -e
```

```cron
0 8 * * * cd /ruta/al/proyecto && /usr/bin/npm run sync:all >> logs/sync.log 2>&1
```

## Pruebas y Sandbox

```bash
npm test              # Suite unitaria y smoke con métricas por repo y total consolidado
npm run test:sandbox  # Ciclo de vida del sandbox con .env.sandbox (remoto bare aislado)
npm run test:remote   # Verificación opt-in contra el repo remoto de pruebas en GitHub
npm run sandbox:create
npm run sandbox:destroy
npm run sandbox:remote
```

## Archivos de Salida

- `<MIRROR_STATE_DIR>/gitlab-synced-dates.json` — Controla commits sincronizados de GitLab por fecha.
- `<MIRROR_STATE_DIR>/bitbucket-synced-dates.json` — Controla commits sincronizados de Bitbucket por fecha.
- `<MIRROR_STATE_DIR>/sync.lock` — Lockfile atómico creado por `bin/sync` para evitar ejecuciones solapadas.

## Requisitos

- Node.js 18+ (probado con Node.js v26.15.0 ESM)
- Git
- Repositorio Git válido en `MIRROR_REPO_PATH` con `user.name` y `user.email` configurados
- Conexión a internet para consultar las APIs de GitLab y/o Bitbucket

## Estructura del Proyecto

```text
├── bin/
│   └── sync
├── logs/
├── scripts/
│   ├── create-sandbox.sh
│   ├── destroy-sandbox.sh
│   └── remote-sandbox.sh
├── src/
│   ├── config/
│   │   └── sync.config.mjs
│   ├── fetchers/
│   │   ├── bitbucket.fetcher.mjs
│   │   └── gitlab.fetcher.mjs
│   ├── lib/
│   │   ├── git.commander.mjs
│   │   └── state.manager.mjs
│   └── index.mjs
├── tests/
│   ├── helpers/
│   │   ├── metrics.reporter.mjs
│   │   └── temp-git.helper.mjs
│   ├── cli.smoke.test.mjs
│   ├── fetchers.test.mjs
│   ├── git.commander.test.mjs
│   ├── sandbox.lifecycle.test.mjs
│   ├── sandbox.remote.test.mjs
│   └── state.manager.test.mjs
├── .env.sandbox
├── .gitignore
├── package.json
├── README.md
├── README.es.md
├── LICENSE
└── CONTRIBUTING.md
```

[Licencia](LICENSE) · [Contribuciones](CONTRIBUTING.md)