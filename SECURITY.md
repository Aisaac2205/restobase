# Security Policy

Restobase handles production database dumps, storage credentials, and restore guardrails, so we take security reports seriously.

## Supported Versions

Security fixes are released on the latest `main` / minor release line. Older minor versions do not receive backports.

| Version | Supported |
| ------- | --------- |
| Latest release (`main`) | Yes |
| Older releases | No |

## Reporting a Vulnerability

**Please do not report security vulnerabilities through public GitHub issues, pull requests, or discussions.**

Instead, report them privately using GitHub's built-in **Private Vulnerability Reporting**:

1. Open the repository's **Security** tab on GitHub.
2. Click **Advisories** → **Report a vulnerability** (or visit `https://github.com/Aisaac2205/restobase/security/advisories/new`).

Please include as much of the following as possible:

- A clear description of the vulnerability and its potential impact.
- Step-by-step reproduction instructions or a minimal proof of concept.
- Affected component(s) (`apps/api`, `apps/web`, Docker image, CI/CD) and version/image tag.
- Any suggested mitigation or patch, if you have one.

## Response Expectations

- We aim to acknowledge reports within **72 hours**.
- Once confirmed, we will work on a fix and coordinate disclosure before publishing a patched release.

## Security Architecture

For details on Restobase's PROD protection invariants, encryption, authentication, RBAC, and audit trail, see:

- English: [docs/en/security-model.md](docs/en/security-model.md)
- Español: [docs/es/security-model.md](docs/es/security-model.md)
