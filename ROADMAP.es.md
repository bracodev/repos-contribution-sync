# 🗺️ Roadmap & Milestones — `repos-contribution-sync`

🌐 **Idioma:** [English](ROADMAP.md) · Español

Planificación consolidada de mejoras funcionales, documentación técnica/operativa y gobernanza bilingüe para la serie **v2.1.x**.

---

## 🚀 `v2.1.0` — CI, Optional Repo Names & README Hygiene

> **Objetivo:** Cerrar las mejoras funcionales de configuración y dar un impacto visual inmediato y claro en la portada del repositorio.

### Tareas e Issues

- [ ] **Integración continua (`ci.yml`):**
  - Consolidar el flujo de pruebas automáticas en `.github/workflows/ci.yml`.
- [ ] **Soporte opcional de nombres reales de repositorio:**
  - Implementar flag de configuración (ej. `MIRROR_INCLUDE_REPO_NAMES=false` por defecto) para mostrar nombres reales en lugar de `project-<hash>` cuando el usuario lo habilite.
  - Documentar la variable en `.env.example` y cubrir el comportamiento con pruebas unitarias en `tests/`.
- [ ] **Plantilla de entorno (`.env.example`):**
  - Dejar en la raíz el archivo plantilla completamente documentado y listo para copiar (`cp .env.example .env`).
- [ ] **Higiene y visibilidad en `README.md`, `README.es.md`, `ROADMAP.md` y `ROADMAP.es.md`:**
  - Publicar y enlazar de forma cruzada `ROADMAP.md` y `ROADMAP.es.md`.
  - Añadir bloque con **ejemplo visual de salida** mostrando cómo luce una tabla/fila dentro de `gitlab-contributions/YYYY/MM-month/README.md`.
  - Aclarar el **alcance y roadmap de Bitbucket** (explicar por qué `BITBUCKET_ENABLED=false` viene desactivado por defecto y qué falta para su paridad con GitLab).
  - Actualizar el árbol de `Project Structure` añadiendo `AGENTS.md`, `package-lock.json`, `ROADMAP.md` y `ROADMAP.es.md`.
  - Mover la nota interna `## 🔀 Git / PR Workflow` (conservar la rama `test/unit-and-smoke-suite`) hacia `CONTRIBUTING.md` y `AGENTS.md`.

---

## 📚 `v2.1.1` — Deep Architecture, Production Ops & Data Specs

> **Objetivo:** Documentar el funcionamiento interno, proteger la integridad de los datos en producción a largo plazo y formalizar los formatos de salida.

### Tareas e Issues

- [ ] **Historial de cambios (`CHANGELOG.md`):**
  - Crear el registro de versiones siguiendo [Keep a Changelog](https://keepachangelog.com) y SemVer, conectado al badge de Release.
- [ ] **Documentación de arquitectura (`docs/ARCHITECTURE.md`):**
  - Detallar el esquema de la base de datos SQLite (`sync_entries`, `sync_runs`, `sync_metadata`).
  - Explicar la sanitización Opción A (`project-<hash>`) y su convivencia con el flag opcional de nombres reales (`MIRROR_INCLUDE_REPO_NAMES`).
  - Diagramar el flujo interno entre *fetchers*, *schedule planner* y *mirror-log writer*.
- [ ] **Operaciones en producción y mantenimiento (`docs/OPERATIONS.md`):**
  - **Respaldos y recuperación (`MIRROR_STATE_DIR`):** Política de backup de `sync-control.sqlite` / `gitlab-state.json` y reconstrucción de estado desde el espejo Markdown para evitar commits duplicados.
  - **Rotación de logs (`cron.log`):** Configuración lista para `logrotate` en Linux y alternativa de truncado periódico.
  - **Migración de entorno:** Guía paso a paso para mover el sincronizador a otro servidor (archivos a copiar, rutas absolutas en `.env` y validación de SSH).
- [ ] **Guía de solución de problemas (`docs/TROUBLESHOOTING.md`):**
  - Limpieza de bloqueos huérfanos en `sync.lock`, resolución de conflictos *non-fast-forward* en `git push`, renovación de `GITLAB_TOKEN` y manejo de *rate limits*.
- [ ] **Especificación de commits y seguridad de pruebas:**
  - Documentar el esquema exacto de los mensajes y metadatos de commits generados en el espejo.
  - Añadir advertencia estricta en `README.md` y `CONTRIBUTING.md` prohibiendo tokens reales en `.env.sandbox` (uso exclusivo de rutas `/tmp/...` y valores ficticios).

---

## 🌐 `v2.1.2` — Bilingual Parity, Code Contracts & Governance

> **Objetivo:** Estandarizar las reglas de documentación en código, completar la paridad EN/ES y automatizar la calidad documental y revisión de PRs.

### Tareas e Issues

- [ ] **Definición de regla de estilo para JSDoc (`CONVENTIONS.md` y `AGENTS.md`):**
  - Establecer explícitamente que no se permiten comentarios *inline* dentro de la lógica; los docblocks JSDoc deben ir únicamente encima de clases/funciones exportadas (o en archivos `.d.ts` separados) para mantener el código limpio y evitar fricciones en futuros PRs.
- [ ] **Cobertura JSDoc en `src/`:**
  - Aplicar la regla definida en `src/config/`, `src/fetchers/` (facilitando futuras extensiones como Bitbucket) y `src/lib/`.
- [ ] **Paridad bilingüe en documentación de comunidad (`*.es.md`):**
  - Crear y enlazar de forma cruzada:
    - `CONTRIBUTING.es.md`
    - `CODE_OF_CONDUCT.es.md`
    - `CONVENTIONS.es.md`
    - `SECURITY.es.md`
- [ ] **Validación automática de enlaces en CI:**
  - Integrar un verificador ligero de enlaces rotos (ej. `lychee`) en `.github/workflows/` para validar referencias relativas y enlaces cruzados entre `README.md`, `*.es.md`, `ROADMAP*.md` y `docs/`.
- [ ] **Gobernanza de colaboradores (`.github/CODEOWNERS`):**
  - Configurar asignación automática de revisores por ruta (`src/`, `tests/`, `docs/`, `.github/`).