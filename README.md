# GitLab Contribution Sync

Mirrors GitLab/Bitbucket contribution activity to a local git repository by creating empty commits.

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

## Configuration

Create a `.env` file:

```bash
# Required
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

- Node.js 18+
- Git configured at `MIRROR_REPO_PATH`

## Cron Example

```bash
0 8 * * * /path/to/bin/sync all >> /dev/null 2>&1
```

## Structure

```
bin/sync             # Executable runner
src/                 # Source code
logs/sync.log        # Log file
```