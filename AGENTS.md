# gitlab-contribution-sync

Personal utility script that mirrors GitLab/Bitbucket contribution activity to a local git repository by creating empty commits.

## Run

```bash
# Using bin executable (recommended for cron)
bin/sync all
bin/sync gitlab
bin/sync bitbucket

# Or via npm scripts
npm run sync:all
npm run sync:gitlab
```

## Config (`.env`)

```bash
# Required for all
MIRROR_REPO_PATH=/path/to/mirror-repo
AUTHOR_EMAIL=your@email.com
AUTHOR_NAME=yourname
GITHUB_REMOTE_URL=git@github.com:user/repo.git

# For GitLab
GITLAB_USERNAME=your_username

# For Bitbucket
BITBUCKET_USERNAME=your_username
BITBUCKET_TOKEN=your_app_password
BITBUCKET_WORKSPACE=your_workspace
```

## Requirements

- Local git repository must exist at `MIRROR_REPO_PATH`
- Git must be configured with `user.name` at the mirror repo
- Node.js 18+ (uses native fetch)

## Output

- `.synced-dates.json` — tracks synced commit counts per date (GitLab)
- `.synced-bitbucket-dates.json` — tracks synced commit counts per date (Bitbucket)
- Creates empty commits dated to match contribution activity
- Auto-pushes to `origin main`

## Structure

```
bin/
└── sync                  # Executable runner with logging

src/
├── config.mjs
├── index.mjs
├── lib/
│   ├── GitCommander.mjs
│   └── StateManager.mjs
└── fetchers/
    ├── GitLab.mjs
    └── Bitbucket.mjs

logs/
└── sync.log              # Auto-generated log file
```

Today's date: Tue Dec 08 2026