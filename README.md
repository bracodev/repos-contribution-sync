# GitLab Contribution Sync

Mirrors GitLab and Bitbucket contribution activity to a local git repository by creating empty commits with matching dates.

## What It Does

This tool fetches your contribution history from GitLab and/or Bitbucket, then creates empty git commits in a mirror repository dated to match your actual contribution activity. This allows you to display your total contribution count on platforms like GitHub.

For example, if you made 5 contributions on GitLab on December 8, 2024, the tool creates 5 empty commits dated December 8, 2024 in your mirror repository.

## Quick Start

```bash
# Install dependencies
npm install

# Run sync
bin/sync all
```

## Usage

```bash
bin/sync all        # Sync GitLab + Bitbucket
bin/sync gitlab     # Sync only GitLab
bin/sync bitbucket  # Sync only Bitbucket
```

Or with npm scripts:

```bash
npm run sync:all
npm run sync:gitlab
npm run sync:bitbucket
```

## Configuration

Create a `.env` file in the project root:

```bash
# Required (used by all sources)
MIRROR_REPO_PATH=/path/to/mirror-repo
AUTHOR_EMAIL=your@email.com
AUTHOR_NAME=yourname
GITHUB_REMOTE_URL=git@github.com:username/repo.git

# For GitLab (optional)
GITLAB_USERNAME=your_gitlab_username

# For Bitbucket (optional)
BITBUCKET_USERNAME=your_bitbucket_username
BITBUCKET_TOKEN=your_app_password
BITBUCKET_WORKSPACE=your_workspace
```

### Generating a GitHub Personal Access Token

1. Go to GitHub → Settings → Developer settings → Personal access tokens → Tokens (classic)
2. Generate new token with `repo` scope
3. Use format: `git@github.com:username/repo.git`

### Generating a Bitbucket App Password

1. Go to Bitbucket → Personal settings → App passwords
2. Create new app password with `repository:read` scope

## Mirror Repository Setup

The tool will automatically create the mirror directory if it doesn't exist, but you need to initialize it as a git repository:

```bash
mkdir -p /path/to/mirror-repo
cd /path/to/mirror-repo
git init
git remote add origin git@github.com:username/repo.git
git config user.name "Your Name"
git config user.email "your@email.com"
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
0 8 * * * /path/to/project/bin/sync all >> /dev/null 2>&1
```

## Output Files

- `logs/sync.log` - Execution logs with timestamps
- `.synced-dates.json` - Tracks synced GitLab commit counts per date
- `.synced-bitbucket-dates.json` - Tracks synced Bitbucket commit counts per date

Both state files are stored in the mirror repository root.

## Requirements

- Node.js 18+
- Git
- Valid git repository at `MIRROR_REPO_PATH` with configured user.name and user.email
- Internet connection to fetch from GitLab/Bitbucket APIs

# GitLab Contribution Sync

Mirrors GitLab and Bitbucket contribution activity to a local git repository by creating empty commits with matching dates.

## What It Does

This tool fetches your contribution history from GitLab and/or Bitbucket, then creates empty git commits in a mirror repository dated to match your actual contribution activity. This allows you to display your total contribution count on platforms like GitHub.

For example, if you made 5 contributions on GitLab on December 8, 2024, the tool creates 5 empty commits dated December 8, 2024 in your mirror repository.

## Quick Start

```bash
# Install dependencies
npm install

# Run sync
bin/sync all
```

## Usage

```bash
bin/sync all        # Sync GitLab + Bitbucket
bin/sync gitlab     # Sync only GitLab
bin/sync bitbucket  # Sync only Bitbucket
```

Or with npm scripts:

```bash
npm run sync:all
npm run sync:gitlab
npm run sync:bitbucket
```

## Configuration

Create a `.env` file in the project root:

```bash
# Required (used by all sources)
MIRROR_REPO_PATH=/path/to/mirror-repo
AUTHOR_EMAIL=your@email.com
AUTHOR_NAME=yourname
GITHUB_REMOTE_URL=git@github.com:username/repo.git

# For GitLab (optional)
GITLAB_USERNAME=your_gitlab_username

# For Bitbucket (optional)
BITBUCKET_USERNAME=your_bitbucket_username
BITBUCKET_TOKEN=your_app_password
BITBUCKET_WORKSPACE=your_workspace
```

### Generating a GitHub Personal Access Token

1. Go to GitHub → Settings → Developer settings → Personal access tokens → Tokens (classic)
2. Generate new token with `repo` scope
3. Use format: `git@github.com:username/repo.git`

### Generating a Bitbucket App Password

1. Go to Bitbucket → Personal settings → App passwords
2. Create new app password with `repository:read` scope

## Mirror Repository Setup

The tool will automatically create the mirror directory if it doesn't exist, but you need to initialize it as a git repository:

```bash
mkdir -p /path/to/mirror-repo
cd /path/to/mirror-repo
git init
git remote add origin git@github.com:username/repo.git
git config user.name "Your Name"
git config user.email "your@email.com"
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
0 8 * * * /path/to/project/bin/sync all >> /dev/null 2>&1
```

## Output Files

- `logs/sync.log` - Execution logs with timestamps
- `.synced-dates.json` - Tracks synced GitLab commit counts per date
- `.synced-bitbucket-dates.json` - Tracks synced Bitbucket commit counts per date

Both state files are stored in the mirror repository root.

## Requirements

- Node.js 18+
- Git
- Valid git repository at `MIRROR_REPO_PATH` with configured user.name and user.email
- Internet connection to fetch from GitLab/Bitbucket APIs

## Project Structure

```
├── bin/
│   └── sync              # Executable runner with logging and validation
├── src/
│   ├── config.mjs        # Environment configuration
│   ├── index.mjs         # CLI entry point
│   ├── lib/
│   │   ├── GitCommander.mjs   # Git operations
│   │   └── StateManager.mjs   # Sync state persistence
│   └── fetchers/
│       ├── GitLab.mjs         # GitLab API
│       └── Bitbucket.mjs      # Bitbucket API
├── logs/                 # Runtime logs
├── .env                  # Configuration (not in git)
├── .gitignore
├── package.json
├── README.md
├── LICENSE               # MIT License
└── CONTRIBUTING.md       # Contribution guidelines
```

---

[License](LICENSE) · [Contributing](CONTRIBUTING.md)