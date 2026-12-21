# 🚀 Repos Contribution Sync

[![Release](https://img.shields.io/github/v/release/bracodev/repos-contribution-sync?style=flat-square&logo=github)](https://github.com/bracodev/repos-contribution-sync/releases/latest)
[![CI](https://img.shields.io/github/actions/workflow/status/bracodev/repos-contribution-sync/ci.yml?branch=main&style=flat-square&logo=githubactions&label=tests)](https://github.com/bracodev/repos-contribution-sync/actions/workflows/ci.yml)
[![Node.js](https://img.shields.io/badge/node-%3E%3D22.13.0-339933?style=flat-square&logo=nodedotjs&logoColor=white)](https://nodejs.org/)
[![SQLite](https://img.shields.io/badge/sqlite-node%3Asqlite-003B57?style=flat-square&logo=sqlite&logoColor=white)](https://nodejs.org/api/sqlite.html)
[![License: MIT](https://img.shields.io/github/license/bracodev/repos-contribution-sync?style=flat-square)](LICENSE)

🌐 **Language:** English · [Español](README.es.md)

Incremental Node.js (ESM) synchronizer that mirrors GitLab contribution activity to a private GitHub mirror repository using sanitized Markdown activity logs organized by year and month under `gitlab-contributions/`.

Bitbucket is disabled by default (`BITBUCKET_ENABLED=false`) without removing `src/fetchers/bitbucket.fetcher.mjs` or its unit tests.

## ✨ What It Does

Instead of creating empty commits (`0 files changed`) or exposing private repository URLs, this tool:

1. Fetches GitLab v4 user events once and caches sanitized Option A metadata locally (no private repository names, URLs, or commit titles).
2. Expands events into sequential entries stored in a native `node:sqlite` control database (`sync-control.sqlite`).
3. Writes one pure-append Markdown row per entry under `gitlab-contributions/YYYY/MM-month/README.md` (or splits months exceeding `200` entries into a `README.md` index plus `week-01.md`..`week-05.md`).
4. Creates one backdated Git commit per entry and runs a single fast-forward `git push` per batch to preserve existing mirror history.

## 📋 Requirements

- **Node.js 22.13.0+** (tested with Node.js v26.15.0 ESM) with native `node:test` and `node:sqlite` (`DatabaseSync`).
- **Git** installed with non-interactive SSH access to the mirror repository.
- **`bash`** (and optional `gh` CLI for Pull Request workflows).
- **`dotenv`** (`^17.2.3`).

## 🛠️ Setup, Folders, and Permissions

Install dependencies, create local directories, and grant execution permissions to the runner and shell scripts:

```bash
npm install
mkdir -p .state
chmod +x bin/sync scripts/create-sandbox.sh scripts/destroy-sandbox.sh scripts/remote-sandbox.sh
```

If `MIRROR_STATE_DIR` or `MIRROR_REPO_PATH` lives outside the project directory, create those paths with ownership matching your current user:

```bash
mkdir -p /path/to/mirror-repo /path/to/state-dir
chown -R "$(id -u):$(id -g)" /path/to/state-dir
```

If sandbox tests fail with `mkdir: Permission denied`, check the nearest parent directory and restore ownership if it was previously created with `sudo`:

```bash
stat -c "%U:%G %a %n" /tmp /tmp/gitlab-sync-sandbox 2>/dev/null
sudo chown -R "$(id -u):$(id -g)" /tmp/gitlab-sync-sandbox
```

## 🪞 Mirror Repository Setup

Clone your existing private mirror repository (recommended so existing commits are preserved):

```bash
git clone git@github.com:your-username/gitlab-activity-mirror.git /path/to/mirror-repo
```

Or initialize a fresh mirror repository at `MIRROR_REPO_PATH`:

```bash
mkdir -p /path/to/mirror-repo
cd /path/to/mirror-repo
git init -b main
git remote add origin git@github.com:your-username/gitlab-activity-mirror.git
git config user.name "Your Name"
git config user.email "you@example.com"
echo "# Activity Mirror" > README.md
git add README.md
git commit -m "chore: init mirror"
git push -u origin main
```

Keep the mirror repository **Private** and enable **Include private contributions on my profile** in GitHub Settings. Use a verified GitHub email in `MIRROR_AUTHOR_EMAIL`.

### 🔑 Unattended SSH Key for Cron (No Passphrase)

If your default `~/.ssh/id_rsa` requires a passphrase, `cron` cannot push non-interactively. Configure a dedicated passphrase-less SSH key strictly for the mirror repository (recommended as a GitHub **Deploy Key** with **Allow write access**):

```bash
chmod 600 ~/.ssh/your_nopass_key
git -C /path/to/mirror-repo config core.sshCommand "ssh -i /home/your-user/.ssh/your_nopass_key -o IdentitiesOnly=yes -o BatchMode=yes"
env -i HOME="$HOME" PATH=/usr/bin:/bin git -C /path/to/mirror-repo ls-remote origin main
env -i HOME="$HOME" PATH=/usr/bin:/bin git -C /path/to/mirror-repo push --dry-run origin main
```

Both commands must succeed without prompting for a passphrase.

## ⚙️ Configuration (`.env`)

Create a `.env` file in the project root (loaded by `src/config/sync.config.mjs`):

```env
MIRROR_REPO_PATH=/path/to/mirror-repo
MIRROR_STATE_DIR=/path/to/state-dir
MIRROR_AUTHOR_NAME=your_name
MIRROR_AUTHOR_EMAIL=you@example.com
MIRROR_LOGS_ROOT=gitlab-contributions
MIRROR_MONTH_SPLIT_THRESHOLD=200

GITHUB_REMOTE_URL=git@github.com:your-username/gitlab-activity-mirror.git
GITHUB_TARGET_BRANCH=main

GITLAB_USERNAME=your_gitlab_username
GITLAB_TOKEN=your_gitlab_token
GITLAB_BASE_URL=[https://gitlab.com/api/v4](https://gitlab.com/api/v4)
GITLAB_TIME_ZONE=America/Caracas

SYNC_BATCH_SIZE=15
SYNC_JITTER_MIN_MINUTES=10
SYNC_JITTER_MAX_MINUTES=30
GIT_SYNC_QUIET=1

BITBUCKET_ENABLED=false
BITBUCKET_USERNAME=your_bitbucket_username
BITBUCKET_WORKSPACE=your_bitbucket_workspace
BITBUCKET_TOKEN=your_bitbucket_token
```

Optional path and schedule variables:

- `GITLAB_CACHE_FILE` (default: `<MIRROR_STATE_DIR>/gitlab-events-cache.json`)
- `SYNC_CONTROL_DB_PATH` (default: `<MIRROR_STATE_DIR>/sync-control.sqlite`)
- `SYNC_CONTROL_EXPORT_PATH` (default: `<MIRROR_STATE_DIR>/sync-control-summary.json`)
- `SYNC_SCHEDULE_EXPORT_PATH` (default: `<MIRROR_STATE_DIR>/gitlab-schedule.json`)
- `SYNC_ACTIVE_START_HOUR` / `SYNC_ACTIVE_END_HOUR` (optional local hour bounds for `--plan`; omit for 24/7)
- `RUN_REMOTE_SANDBOX_TEST=1` (enables the opt-in remote verification test `tests/sandbox.remote.test.mjs`)

Automated tests always run with `DOTENV_CONFIG_PATH=/dev/null` so `.env` is ignored.

For isolated local or remote verification, configure `.env.sandbox` with **literal absolute paths** (do not use `${SANDBOX_ROOT}` interpolation inside `.env.sandbox`):

```env
SANDBOX_ROOT=/tmp/gitlab-sync-sandbox
SANDBOX_BARE_REMOTE=/tmp/gitlab-sync-sandbox/remote.git
MIRROR_REPO_PATH=/tmp/gitlab-sync-sandbox/mirror
MIRROR_STATE_DIR=/tmp/gitlab-sync-sandbox/state
GITHUB_TARGET_BRANCH=main
MIRROR_AUTHOR_NAME=your_name
MIRROR_AUTHOR_EMAIL=you@example.com
```

## 🗂️ Mirror Log Layout (Option A)

The root `README.md` of the mirror repository remains static. All synced entries live under `gitlab-contributions/`:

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

- Numeric month prefixes (`01-january`..`12-december`) preserve chronological order on GitHub.
- Weekly splits are bounded inside each month: `week-01` (days 01–07), `week-02` (08–14), `week-03` (15–21), `week-04` (22–28), and `week-05` (29–31).
- Each row logs only sanitized metadata: UTC timestamp, event ID, hashed project identifier (`project-<hash>`), action, generic/hashed ref, and part index (`1/N`).

## 💻 Usage and npm Scripts

```bash
npm run test                       # Full node:test suite (DOTENV_CONFIG_PATH=/dev/null)
npm run test:sandbox               # Sandbox lifecycle tests using .env.sandbox
npm run test:dry-run               # GitLabCalendarSync unit tests
npm run sync:dry-run               # Dry run for enabled providers
npm run sync:dry-run:gitlab        # GitLab dry run (reads local cache if available)
npm run sync:dry-run:bitbucket     # Prints SKIPPED when BITBUCKET_ENABLED=false
npm run inspect:gitlab-events      # Inspect sanitized events and cache status
npm run sync:gitlab:refresh        # Refetch GitLab API cache and print monthly layout
npm run sync:gitlab:plan           # Populate SQLite DB and export schedule JSON
npm run sync:gitlab:status         # Print SQLite progress summary and recent runs
npm run sync:gitlab:batch:dry-run  # Preview next batch without touching Git or SQLite
npm run sync:gitlab:batch          # Execute next batch and fast-forward push
npm run sync:gitlab:cron           # Run ./bin/sync with lockfile and 10-30 min jitter
npm run sync:gitlab:export-control # Export sync-control-summary.json
```

Useful flags for `node src/index.mjs gitlab`:

- `--refresh`: refetch events from GitLab API v4 and overwrite local cache.
- `--since <YYYY-MM-DD>` / `--until <YYYY-MM-DD>`: restrict planning or batch selection.
- `--batch-size <n>`: override entries processed per batch (e.g. `--batch-size 3` for a pilot).
- `--jitter-min <m>` / `--jitter-max <m>`: set jitter range in minutes.
- `--active-hours <HH-HH|off>`: limit `--plan` to local hours or `off` for 24/7.
- `--respect-schedule`: only execute entries with `planned_run_at <= now`.
- `--no-push`: commit locally without pushing (entries are still marked `synced` in SQLite).
- `--show-layout`: print single-README vs weekly-split monthly layout.

## ⏰ Cron Job Setup (5–15 min intervals, all day while PC is on)

`cron` runs with a minimal environment and does not load `nvm` or `~/.bashrc`. Always:

1. Check your absolute `node` path with `command -v node`.
2. Define `PATH` in `crontab` including Node's directory.
3. Run `mkdir -p <MIRROR_STATE_DIR>` before redirecting `>> cron.log 2>&1` (otherwise the shell aborts silently before `./bin/sync` starts).

Using `*/10 * * * *` with `--jitter-min 0 --jitter-max 5` produces non-overlapping runs spaced between **5 and 15 minutes** (10-minute average) whenever the machine is on:

```cron
PATH=/path/to/node/bin:/usr/local/bin:/usr/bin:/bin
*/10 * * * * mkdir -p /path/to/state-dir && cd /path/to/project && /path/to/node/bin/node ./bin/sync gitlab --sync-batch --jitter-min 0 --jitter-max 5 >> /path/to/state-dir/cron.log 2>&1
```

Monitor logs with:

```bash
tail -f /path/to/state-dir/cron.log
```

## 🗄️ Output Files (inside `MIRROR_STATE_DIR`)

- `gitlab-events-cache.json` — Cached sanitized Option A GitLab events.
- `sync-control.sqlite` — Primary SQLite control database (`sync_entries`, `sync_runs`, `sync_metadata`).
- `sync-control-summary.json` — Exported progress summary JSON.
- `gitlab-schedule.json` — Exported planned batch schedule JSON.
- `gitlab-state.json` — Synced contribution counts per date (`{ "counts": {} }`).
- `gitlab-progress.json` — Latest cursor and batch counters.
- `sync.lock` — Atomic lockfile created by `bin/sync` (`wx` flag) to prevent overlapping runs.
- `cron.log` — Combined stdout/stderr log from cron runs.

## 🧪 Tests and Sandbox Scripts

```bash
npm run test
npm run test:sandbox
npm run test:dry-run
bash scripts/create-sandbox.sh .env.sandbox
bash scripts/destroy-sandbox.sh .env.sandbox
RUN_REMOTE_SANDBOX_TEST=1 DOTENV_CONFIG_PATH=/dev/null node --test tests/sandbox.remote.test.mjs
```

Note: `tests/sandbox.lifecycle.test.mjs` removes `SANDBOX_ROOT` in its `after()` hook via `scripts/destroy-sandbox.sh`. Keep `SANDBOX_ROOT` separate from your production mirror directory.

## 📁 Project Structure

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

## 🔀 Git / PR Workflow

When merging changes via `gh`, keep the `test/unit-and-smoke-suite` branch and do not pass `--delete-branch`.

## 📄 License & Community

[License](LICENSE) · [Contributing](CONTRIBUTING.md) · [Code of Conduct](CODE_OF_CONDUCT.md) · [Security](SECURITY.md) · [Conventions](CONVENTIONS.md)