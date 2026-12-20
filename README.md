# GitLab Contribution Sync

Mirrors GitLab contribution activity to a local git repository by creating empty commits with matching dates.

## What It Does

This tool fetches your contribution history from GitLab, then creates empty git commits in a mirror repository dated to match your actual contribution activity. This allows you to display your total contribution count on platforms like GitHub.

For example, if you made 5 contributions on GitLab on December 8, 2024, the tool creates 5 empty commits dated December 8, 2024 in your mirror repository.

## Quick Start

```bash
# Install dependencies
npm install

# Run sync
node src/index.mjs gitlab
```

## Usage

```bash
node src/index.mjs gitlab     # Sync GitLab contributions
```

## Configuration

Create a `.env` file in the project root (loaded by `config/sync.config.mjs`):

```env
MIRROR_REPO_PATH=/path/to/mirror-repo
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

### Generating a GitHub Personal Access Token

1. Go to GitHub → Settings → Developer settings → Personal access tokens → Tokens (classic)
2. Generate new token with `repo` scope
3. Use format: `git@github.com:your-username/mirror-repo.git`

## Mirror Repository Setup

The tool expects a valid local git repository at `MIRROR_REPO_PATH`:

```bash
mkdir -p /path/to/mirror-repo
cd /path/to/mirror-repo
git init
git remote add origin git@github.com:your-username/mirror-repo.git
git config user.name "Your Name"
git config user.email "you@example.com"
# Make at least one initial commit
echo "# Mirror" > README.md
git add .
git commit -m "initial commit"
git push -u origin main
```

## Cron Job Example

To run daily at 8 AM:

```bash
# Edit crontab
crontab -e

# Add this line
0 8 * * * cd /path/to/project && node src/index.mjs gitlab >> /dev/null 2>&1
```

## Output Files

- `.state/gitlab-synced-dates.json` (under `STATE_DIR`, defaulting to `.state` in the project root) - Tracks synced GitLab commit counts per date

## Requirements

- Node.js 18+
- Git
- Valid git repository at `MIRROR_REPO_PATH` with configured `user.name` and `user.email`
- Internet connection to fetch from the GitLab API

## Project Structure

```text
├── config/
│   └── sync.config.mjs        # Environment and sync configuration
├── src/
│   ├── index.mjs              # CLI entry point
│   ├── lib/
│   │   ├── git.commander.mjs  # Git operations
│   │   └── state.manager.mjs  # Sync state persistence
│   └── fetchers/
│       └── gitlab.fetcher.mjs # GitLab API fetcher
├── .env                       # Configuration (not in git)
├── .gitignore
├── package.json
├── README.md
├── README.es.md
├── LICENSE                    # MIT License
└── CONTRIBUTING.md            # Contribution guidelines
```

---

[License](LICENSE) · [Contributing](CONTRIBUTING.md)