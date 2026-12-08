# Contributing to GitLab Contribution Sync

Thank you for your interest in contributing!

## How to Contribute

1. **Fork** the repository
2. Create a **feature branch**: `git checkout -b feature/my-feature`
3. **Commit** your changes: `git commit -m "feat: add new feature"`
4. **Push** to the branch: `git push origin feature/my-feature`
5. Open a **Pull Request**

## Development Setup

```bash
# Clone your fork
git clone git@github.com:yourusername/gitlab-contribution-sync.git
cd gitlab-contribution-sync

# Install dependencies
npm install

# Run in development
bin/sync all
```

## Code Style

- Use ES modules (`.mjs`)
- Follow existing module structure
- Add JSDoc comments for new functions

## Testing

Run the sync manually to test:

```bash
bin/sync gitlab
bin/sync bitbucket
```

Check logs in `logs/sync.log`.

## Commit Messages

Follow [Conventional Commits](https://www.conventionalcommits.org/):

- `feat:` new feature
- `fix:` bug fix
- `refactor:` code refactoring
- `docs:` documentation changes
- `chore:` maintenance

## Questions?

Open an issue for bugs or feature requests.