# Repos Contribution Sync

Mirrors GitLab and Bitbucket contribution activity to a local Git repository by creating empty commits with matching dates for mirror repositories (such as on GitHub).

## What It Does

This tool fetches your contribution history from GitLab and/or Bitbucket, then creates empty Git commits in a mirror repository dated to match your actual contribution activity.

For example, if you made 5 contributions on GitLab on December 8, 2024, the tool creates 5 empty commits dated December 8, 2024 in the repository configured by `MIRROR_REPO_PATH`.

## Quick Start

```bash
# Install dependencies
npm install

# Run unified sync (GitLab + Bitbucket)
npm run start

# Or run per provider
npm run sync:gitlab
npm run sync:bitbucket
npm run sync:all
```

## Usage

```bash
node src/index.mjs gitlab      # Sync GitLab contributions
node src/index.mjs bitbucket   # Sync Bitbucket contributions
node src/index.mjs all         # Sync both providers
node bin/sync all              # Atomic lockfile runner (cron-ready)
```

## Configuration

Create a `.env` file in the project root (loaded by `src/config/sync.config.mjs`):

```env
MIRROR_REPO_PATH=/path/to/mirror-repo
MIRROR_STATE_DIR=.state
MIRROR_AUTHOR_NAME=your_name
MIRROR_AUTHOR_EMAIL=you@example.com

GITHUB_REMOTE_URL=git@github.com:your-username/mirror-repo.git
GITHUB_TARGET_BRANCH=main

GITLAB_USERNAME=your_gitlab_username

BITBUCKET_USERNAME=your_bitbucket_username
BITBUCKET_WORKSPACE=your_bitbucket_workspace
BITBUCKET_TOKEN=your_bitbucket_app_password
```

For isolated local or remote verification, `.env.sandbox` is used by `npm run sandbox:create`, `npm run sandbox:destroy`, `npm run sandbox:remote`, `npm run test:sandbox`, and `npm run test:remote`.

### Control Flags and Quiet Output

- `GIT_SYNC_QUIET=1` (or `MIRROR_QUIET=1`): silences `git push` / `git fetch` output in `GitCommander` and test scripts to keep console output clean.
- `RUN_REMOTE_SANDBOX_TEST=1`: enables the opt-in `tests/sandbox.remote.test.mjs` check against the configured remote test repository.

### SSH / GitHub Access

1. Configure your SSH key on GitHub (or a token with `repo` scope if using HTTPS).
2. Use SSH format for `GITHUB_REMOTE_URL`: `git@github.com:your-username/mirror-repo.git`.

## Mirror Repository Setup

The tool expects a valid local Git repository at `MIRROR_REPO_PATH`:

```bash
mkdir -p /path/to/mirror-repo
cd /path/to/mirror-repo
git init -b main
git remote add origin git@github.com:your-username/mirror-repo.git
git config user.name "Your Name"
git config user.email "you@example.com"
echo "# Mirror" > README.md
git add README.md
git commit -m "chore: init mirror"
git push -u origin main
```

## Cron Job Example

Run daily at 8:00 AM using the lockfile-guarded runner (`sync.lock`):

```bash
crontab -e
```

```cron
0 8 * * * cd /path/to/project && /usr/bin/npm run sync:all >> logs/sync.log 2>&1
```

## Tests and Sandbox

```bash
npm test              # Unit and smoke tests with per-repo and consolidated metrics
npm run test:sandbox  # Sandbox lifecycle tests using .env.sandbox (isolated bare remote)
npm run test:remote   # Opt-in verification against the GitHub test repository
npm run sandbox:create
npm run sandbox:destroy
npm run sandbox:remote
```

## Output Files

- `<MIRROR_STATE_DIR>/gitlab-synced-dates.json` — Tracks synced GitLab commit counts per date.
- `<MIRROR_STATE_DIR>/bitbucket-synced-dates.json` — Tracks synced Bitbucket commit counts per date.
- `<MIRROR_STATE_DIR>/sync.lock` — Atomic lockfile created by `bin/sync` to prevent overlapping runs.

## Requirements

- Node.js 18+ (tested with Node.js v26.15.0 ESM)
- Git
- Valid Git repository at `MIRROR_REPO_PATH` with configured `user.name` and `user.email`
- Internet connection to fetch from GitLab and/or Bitbucket APIs

## Project Structure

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

[License](LICENSE) · [Contributing](CONTRIBUTING.md)