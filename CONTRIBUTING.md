# 🤝 Contributing to Repos Contribution Sync

Thank you for your interest in contributing!

## 🚀 How to Contribute

1. Fork the repository.
2. Create a branch from `main` (for example: `feat/my-feature` or `fix/my-fix`).
3. Make your changes following `CONVENTIONS.md` and ES module (`.mjs`) patterns.
4. Run the automated test suite before pushing:

```bash
DOTENV_CONFIG_PATH=/dev/null npm test
```

5. Commit using [Conventional Commits](https://www.conventionalcommits.org/):
   - `feat:` new feature
   - `fix:` bug fix
   - `refactor:` code refactoring
   - `test:` test additions or fixes
   - `docs:` documentation updates
   - `chore:` maintenance tasks
6. Push your branch and open a Pull Request using the PR template.

## 🛠️ Development Setup

```bash
git clone git@github.com:bracodev/repos-contribution-sync.git
cd repos-contribution-sync
npm install
chmod +x bin/sync scripts/create-sandbox.sh scripts/destroy-sandbox.sh scripts/remote-sandbox.sh
```

## 🧪 Testing Guidelines

- Always keep tests isolated from `.env` by using `DOTENV_CONFIG_PATH=/dev/null`.
- Do not commit `.env`, `.env.local`, real tokens, or private repository URLs.
- For sandbox lifecycle checks, use `.env.sandbox` with paths outside your production mirror directory.

```bash
npm run test
npm run test:sandbox
npm run test:dry-run
```

## 🔀 Pull Request Rules

- Keep PRs focused and small.
- Describe what changed and how it was verified.
- When merging via `gh`, preserve `test/unit-and-smoke-suite` and do not pass `--delete-branch`.