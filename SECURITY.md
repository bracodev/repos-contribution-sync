# Security Policy

## Supported Versions

| Version | Supported |
| ------- | --------- |
| `v2.x`  | ✅ Yes     |
| `v1.x`  | ❌ No      |

## Reporting a Vulnerability

Do **not** open a public GitHub issue for security vulnerabilities.

Instead, email **hi@braco.dev** with:

- A clear description of the vulnerability and potential impact.
- Steps to reproduce (using sanitized dummy data — never real tokens or private URLs).
- Affected version or commit SHA.

## Secret Hygiene

- Never commit `.env`, personal access tokens, or SSH private keys.
- Use a dedicated Deploy Key without passphrase scoped exclusively to the mirror repository.
- Rotate any token immediately if it is accidentally exposed in logs, screenshots, or commits.