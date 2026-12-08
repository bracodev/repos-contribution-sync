# GitLab Contribution Sync

Sincroniza tu actividad de contribuciones de GitLab y Bitbucket a un repositorio git local creando commits vacíos con las fechas correspondientes.

## Qué hace

Esta herramienta obtiene tu historial de contribuciones de GitLab y/o Bitbucket, y crea commits vacíos en un repositorio espejo con fechas que coinciden con tu actividad real. Esto te permite mostrar tu cantidad total de contribuciones en plataformas como GitHub.

Por ejemplo, si hiciste 5 contribuciones en GitLab el 8 de diciembre de 2024, la herramienta crea 5 commits vacíos fechados el 8 de diciembre de 2024 en tu repositorio espejo.

## Inicio rápido

```bash
# Instalar dependencias
npm install

# Ejecutar sincronización
bin/sync all
```

## Uso

```bash
bin/sync all        # Sincronizar GitLab + Bitbucket
bin/sync gitlab     # Sincronizar solo GitLab
bin/sync bitbucket  # Sincronizar solo Bitbucket
```

O con scripts npm:

```bash
npm run sync:all
npm run sync:gitlab
npm run sync:bitbucket
```

## Configuración

Crea un archivo `.env` en la raíz del proyecto:

```bash
# Requerido (usado por todas las fuentes)
MIRROR_REPO_PATH=/ruta/al/repo-espejo
AUTHOR_EMAIL=tu@email.com
AUTHOR_NAME=tu_nombre
GITHUB_REMOTE_URL=git@github.com:usuario/repo.git

# Para GitLab (opcional)
GITLAB_USERNAME=tu_usuario_gitlab

# Para Bitbucket (opcional)
BITBUCKET_USERNAME=tu_usuario_bitbucket
BITBUCKET_TOKEN=tu_app_password
BITBUCKET_WORKSPACE=tu_workspace
```

### Generar un Token de Acceso Personal de GitHub

1. Ve a GitHub → Configuración → Configuración de desarrollo → Tokens de acceso personal → Tokens (clásico)
2. Genera un nuevo token con alcance `repo`
3. Usa el formato: `git@github.com:usuario/repo.git`

### Generar una Contraseña de Aplicación de Bitbucket

1. Ve a Bitbucket → Configuración personal → Contraseñas de aplicación
2. Crea una nueva contraseña de aplicación con alcance `repository:read`

## Configuración del Repositorio Espejo

La herramienta creará automáticamente el directorio espejo si no existe, pero necesitas inicializarlo como repositorio git:

```bash
mkdir -p /ruta/al/repo-espejo
cd /ruta/al/repo-espejo
git init
git remote add origin git@github.com:usuario/repo.git
git config user.name "Tu Nombre"
git config user.email "tu@email.com"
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
0 8 * * * /ruta/al/proyecto/bin/sync all >> /dev/null 2>&1
```

## Archivos de Salida

- `logs/sync.log` - Registros de ejecución con marcas de tiempo
- `.synced-dates.json` - Kontrola la cantidad de commits de GitLab sincronizados por fecha
- `.synced-bitbucket-dates.json` - Kontrola la cantidad de commits de Bitbucket sincronizados por fecha

Ambos archivos de estado se almacenan en la raíz del repositorio espejo.

## Requisitos

- Node.js 18+
- Git
- Repositorio git válido en `MIRROR_REPO_PATH` con user.name y user.email configurados
- Conexión a internet para obtener datos de las APIs de GitLab/Bitbucket

## Estructura del Proyecto

```
├── bin/
│   └── sync              # Ejecutable con logging y validación
├── src/
│   ├── config.mjs        # Configuración de entorno
│   ├── index.mjs         # Punto de entrada CLI
│   ├── lib/
│   │   ├── GitCommander.mjs   # Operaciones git
│   │   └── StateManager.mjs   # Persistencia del estado de sincronización
│   └── fetchers/
│       ├── GitLab.mjs         # API de GitLab
│       └── Bitbucket.mjs      # API de Bitbucket
├── logs/                 # Registros de ejecución
├── .env                  # Configuración (no en git)
├── .gitignore
├── package.json
├── README.md
├── README.es.md
├── LICENSE               # Licencia MIT
└── CONTRIBUTING.md       # Guía de contribuciones
```

---

[Licencia](LICENSE) · [Contribuciones](CONTRIBUTING.md)