# 🗺️ Roadmap & Milestones — `repos-contribution-sync`

🌐 **Language:** English · [Español](ROADMAP.es.md)

Consolidated plan for functional improvements, technical and operational documentation, and bilingual governance across the **v2.1.x** series.

---

## 🚀 `v2.1.0` — CI, Optional Repo Names & README Hygiene

> **Goal:** Complete configuration and functional refinements while delivering immediate visual clarity on the repository landing page.

### Tasks & Issues

- [ ] **Continuous Integration (`ci.yml`):**
  - Consolidate the automated test workflow in `.github/workflows/ci.yml`.
- [ ] **Optional Real Repository Names:**
  - Implement a configuration flag (e.g. `MIRROR_INCLUDE_REPO_NAMES=false` by default) to display real repository names instead of `project-<hash>` when explicitly enabled by the user.
  - Document the variable in `.env.example` and cover both modes with unit tests in `tests/`.
- [ ] **Environment Template (`.env.example`):**
  - Keep a fully documented template file at the repository root ready to copy (`cp .env.example .env`).
- [ ] **README & Roadmap Hygiene (`README.md`, `README.es.md`, `ROADMAP.md`, `ROADMAP.es.md`):**
  - Publish and cross-link `ROADMAP.md` and `ROADMAP.es.md`.
  - Add a **sample output block** showing how rows/tables render inside `gitlab-contributions/YYYY/MM-month/README.md`.
  - Clarify **Bitbucket scope and roadmap** (why `BITBUCKET_ENABLED=false` is disabled by default and what is required to reach parity with GitLab).
  - Update the `Project Structure` tree to include `AGENTS.md`, `package-lock.json`, `ROADMAP.md`, and `ROADMAP.es.md`.
  - Move the internal `## 🔀 Git / PR Workflow` rule (preserve the `test/unit-and-smoke-suite` branch) from `README.md` to `CONTRIBUTING.md` and `AGENTS.md`.

---

## 📚 `v2.1.1` — Deep Architecture, Production Ops & Data Specs

> **Goal:** Document internal design, safeguard long-term production data integrity, and formalize generated output formats.

### Tasks & Issues

- [ ] **Changelog (`CHANGELOG.md`):**
  - Create a version history following [Keep a Changelog](https://keepachangelog.com) and SemVer, linked from the Release badge.
- [ ] **Architecture Documentation (`docs/ARCHITECTURE.md`):**
  - Detail the SQLite control schema (`sync_entries`, `sync_runs`, `sync_metadata`).
  - Explain Option A sanitization (`project-<hash>`) and how it coexists with `MIRROR_INCLUDE_REPO_NAMES`.
  - Diagram the internal data flow across fetchers, schedule planner, and mirror-log writer.
- [ ] **Production Operations & Maintenance (`docs/OPERATIONS.md`):**
  - **Backup & recovery (`MIRROR_STATE_DIR`):** Backup policy for `sync-control.sqlite` / `gitlab-state.json` and state reconstruction from existing mirror Markdown logs to prevent duplicate commits.
  - **Log rotation (`cron.log`):** Ready-to-use Linux `logrotate` configuration plus a periodic truncation alternative.
  - **Environment migration:** Step-by-step guide to move the synchronizer to another server (files to migrate, absolute paths in `.env`, and passphrase-less SSH verification).
- [ ] **Troubleshooting Guide (`docs/TROUBLESHOOTING.md`):**
  - Orphaned `sync.lock` cleanup, non-fast-forward `git push` resolution, `GITLAB_TOKEN` renewal, and API rate-limit handling.
- [ ] **Commit Schema Spec & Sandbox Safety:**
  - Document the exact title, body, metadata, and backdated timestamp format (`GIT_AUTHOR_DATE` / `GIT_COMMITTER_DATE`) generated in the mirror repository.
  - Add an explicit warning in `README.md` and `CONTRIBUTING.md` prohibiting real tokens in `.env.sandbox` (restrict to `/tmp/...` paths and dummy values).

---

## 🌐 `v2.1.2` — Bilingual Parity, Code Contracts & Governance

> **Goal:** Standardize code documentation rules, finish EN/ES parity, and automate documentation quality and PR review routing.

### Tasks & Issues

- [ ] **JSDoc Style Rule (`CONVENTIONS.md` and `AGENTS.md`):**
  - Explicitly state that inline comments inside logic are disallowed; JSDoc docblocks belong strictly above exported classes/functions (or in separate `.d.ts` files) to keep source files clean and avoid PR friction.
- [ ] **JSDoc Coverage in `src/`:**
  - Apply the agreed rule across `src/config/`, `src/fetchers/` (making future extensions such as Bitbucket easier), and `src/lib/`.
- [ ] **Bilingual Community Docs Parity (`*.es.md`):**
  - Create and cross-link:
    - `CONTRIBUTING.es.md`
    - `CODE_OF_CONDUCT.es.md`
    - `CONVENTIONS.es.md`
    - `SECURITY.es.md`
- [ ] **Automated Link Checking in CI:**
  - Integrate a lightweight broken-link checker (e.g. `lychee`) in `.github/workflows/` to validate relative references and cross-links across `README.md`, `*.es.md`, `ROADMAP*.md`, and `docs/`.
- [ ] **Maintainer Governance (`.github/CODEOWNERS`):**
  - Configure automatic reviewer assignment by path (`src/`, `tests/`, `docs/`, `.github/`).