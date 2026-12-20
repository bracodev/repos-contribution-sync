# GitLab Contribution Sync

Sincroniza tu actividad de contribuciones de GitLab a un repositorio git local creando commits vacíos con las fechas correspondientes.

## Qué hace

Esta herramienta obtiene tu historial de contribuciones de GitLab y crea commits vacíos en un repositorio espejo con fechas que coinciden con tu actividad real. Esto te permite mostrar tu cantidad total de contribuciones en plataformas como GitHub.

Por ejemplo, si hiciste 5 contribuciones en GitLab el 8 de diciembre de 2024, la herramienta crea 5 commits vacíos fechados el 8 de diciembre de 2024 en tu repositorio espejo.

## Inicio rápido

```bash
# Instalar dependencias
npm install

# Ejecutar sincronización
node src/index.mjs gitlab
```

## Uso

```bash
node src/index.mjs gitlab     # Sincronizar contribuciones de GitLab
```

## Configuración

Crea un archivo `.env` en la raíz del proyecto (cargado por `config/sync.config.mjs`):

```env
MIRROR_REPO_PATH=/ruta/al/repo-espejo
AUTHOR_EMAIL=you@example.com
STATE_DIR=.state
AUTHOR_NAME=your_name
TARGET_BRANCH=main

GITLAB_USERNAME=your_gitlab_username

GITHUB_REMOTE_URL=git@github.com:your-username/mirror-repo.git

BITBUCKET_USERNAME=your_bitbucket_username
BITBUCKET_WORKSPACE=your_bitbucket_workspace
BITBUCKET_TOKEN=your_bitbucket_app_password
```

### Generar un Token de Acceso Personal de GitHub

1. Ve a GitHub → Configuración → Configuración de desarrollo → Tokens de acceso personal → Tokens (clásico)
2. Genera un nuevo token con alcance `repo`
3. Usa el formato: `git@github.com:your-username/mirror-repo.git`

## Configuración del Repositorio Espejo

La herramienta espera un repositorio git local válido en `MIRROR_REPO_PATH`:

```bash
mkdir -p /ruta/al/repo-espejo
cd /ruta/al/repo-espejo
git init
git remote add origin git@github.com:your-username/mirror-repo.git
git config user.name "Tu Nombre"
git config user.email "you@example.com"
# Haz al menos un commit inicial
echo "# Espejo" > README.md
git add .
git commit -m "commit inicial"
git push -u origin main
```

## Ejemplo de Cron Job

Para ejecutar diariamente a las 8 AM:

```bash
# Editar crontab
crontab -e

# Añadir esta línea
0 8 * * * cd /ruta/al/proyecto && node src/index.mjs gitlab >> /dev/null 2>&1
```

## Archivos de Salida

- `.state/gitlab-synced-dates.json` (dentro de `STATE_DIR`, por defecto `.state` en la raíz del proyecto) - Controla la cantidad de commits de GitLab sincronizados por fecha

## Requisitos

- Node.js 18+
- Git
- Repositorio git válido en `MIRROR_REPO_PATH` con `user.name` y `user.email` configurados
- Conexión a internet para obtener datos de la API de GitLab

## Estructura del Proyecto

```text
├── config/
│   └── sync.config.mjs        # Configuración de entorno y sincronización
├── src/
│   ├── index.mjs              # Punto de entrada CLI
│   ├── lib/
│   │   ├── git.commander.mjs  # Operaciones git
│   │   └── state.manager.mjs  # Persistencia del estado de sincronización
│   └── fetchers/
│       └── gitlab.fetcher.mjs # Obtención de datos desde la API de GitLab
├── .env                       # Configuración (no en git)
├── .gitignore
├── package.json
├── README.md
├── README.es.md
├── LICENSE                    # Licencia MIT
└── CONTRIBUTING.md            # Guía de contribuciones
```

---

[Licencia](LICENSE) · [Contribuciones](CONTRIBUTING.md)