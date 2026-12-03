# Contributing to Restobase

Thank you for your interest in contributing to Restobase! This guide explains how to set up the repository, format commits for our automated release pipeline, and submit pull requests.

> For detailed architecture and coding conventions, see [docs/en/conventions.md](docs/en/conventions.md) (Español: [docs/es/conventions.md](docs/es/conventions.md)).

---

## Prerequisites & Local Setup

- **Node.js**: version pinned in `.nvmrc` (`>=22.23.5 <23`)
- **pnpm**: `10.30.0` (declared in `package.json`)
- **Docker** (optional, for local PostgreSQL, Redis, and test databases)

```bash
pnpm install
cp .env.example .env
```

For full local development and Docker Compose instructions, see [docs/en/local-development.md](docs/en/local-development.md) ([Español](docs/es/local-development.md)).

---

## Branching & Pull Request Workflow

1. Sync your local `main` branch before starting:
   ```bash
   git checkout main
   git pull origin main
   ```
2. Create a focused branch from `main` using a descriptive prefix (e.g. `fix/short-description`, `feat/short-description`, `refactor/short-description`, `docs/short-description`).
3. Keep each PR focused on a single deliverable change (aim for `<= 400` changed lines; if a PR must be larger, briefly explain why in the PR description).
4. Write PR titles and descriptions in **English** and fill out [`.github/pull_request_template.md`](.github/pull_request_template.md).

---

## Commit Conventions & Automated Releases

Merging into `main` runs **Semantic Release** (`.releaserc.json`) after CI passes. When a release is triggered, GitHub Actions tags a new version and builds/publishes multi-arch container images (`restobase-api` and `restobase-web`) to GHCR.

Because commit types directly control versioning and container publishing, follow these rules strictly:

### Commit Types

| Type | Release Bump | When to use it |
|------|--------------|----------------|
| `fix:` | **patch** (`0.1.0 → 0.1.1`) | Bug fixes and user-visible improvements or hardening of existing functionality |
| `perf:` | **patch** (`0.1.0 → 0.1.1`) | Performance improvements with no API change |
| `feat:` | **minor** (`0.1.0 → 0.2.0`) | **Only** brand-new user-visible functionality (something the user could not do before) |
| `feat!:` / `BREAKING CHANGE:` | **major** (`0.1.0 → 1.0.0`) | Breaking changes (always include a `BREAKING CHANGE:` footer explaining the migration path) |
| `refactor:` | *no release* | Internal code improvements or restructuring with no user-visible behavior change |
| `chore:`, `docs:`, `build:`, `ci:`, `style:`, `test:` | *no release* | Maintenance, documentation, tooling, CI, formatting, or test-only changes |

### `feat:` vs `fix:` vs `refactor:`

- **Do not use `feat:` when fixing or improving an existing feature.** Reserve `feat:` strictly for genuinely new capabilities.
- If you are fixing a bug or improving/hardening existing user-visible behavior that should ship in a new release, use **`fix:`** (or **`perf:`** for performance improvements) so it cuts a `patch` release instead of a `minor` release.
- If the improvement is purely internal (cleanup, extraction, refactoring) and does not need a new release, use **`refactor:`**.

### Strict Rule: No Scopes or Parentheses

Do **not** include scopes in parentheses in commit subjects:

```text
✅ fix: handle connection timeout gracefully
✅ feat: add on-demand backup endpoint
✅ refactor: simplify auth guard session validation
✅ docs: add pull request template

❌ fix(connections): handle connection timeout gracefully
❌ feat(backup): add on-demand backup endpoint
❌ chore(deps): upgrade NestJS
```

---

## Project Invariants to Keep in Mind

- **Modern TypeScript & React**: Keep `strict: true` clean and avoid `any` (use explicit types, discriminated unions, and `unknown` with narrowing). In `apps/web`, keep components modular (SRP), move stateful/fetching logic into custom `use*` hooks, avoid unnecessary `useEffect`, use stable entity IDs as keys, and keep `en`/`es` UI strings in sync.
- **No cross-app imports**: `apps/web` must never import from `apps/api`.
- **Sync cross-app contracts in the same PR**:
  - Backend enums in `apps/api/src/database/enums/` must be mirrored as union types in `apps/web/src/types/` or `apps/web/src/features/<feature>/types.ts`.
  - Access control features must be added to both `apps/api/src/common/authorization/permissions.ts` (`@RequirePermission('<feature>')`) and `apps/web/src/shared/lib/sections.ts`.
- **Environment variables & secrets**: Never commit `.env` files with real values. Document any new or changed variable in `.env.example`, `docs/en/environment-variables.md`, and `docs/es/environment-variables.md`.
- **Comments & bilingual documentation**: Avoid unnecessary inline comments that narrate the code and drift over time; reserve code comments strictly for non-obvious *why*s (security invariants, workarounds, external constraints). When adding new functionality or changing behavior, document it in both `docs/en/` and `docs/es/` instead.

---

## Verification Before Opening a PR

Run the same checks that CI enforces (`.github/workflows/ci.yml`):

```bash
pnpm run lint
pnpm run typecheck
pnpm run test
pnpm run build
```

If you added or updated dependencies, also run:

```bash
pnpm run audit:production
```

Include the exact commands you ran and their results in the **Verification** section of your PR. If any suite was skipped locally (for example, PostgreSQL integration tests or Playwright E2E tests), note it explicitly so reviewers know CI covers it.

---

## Licensing

- **Core platform** (`apps/api`, `apps/web`, `e2e`, and root workspace): licensed under [FSL-1.1-ALv2](LICENSE.md).
- **Landing page and brand assets** (`apps/landing`, Restobase name and logos): **All Rights Reserved** — see [`apps/landing/LICENSE.md`](apps/landing/LICENSE.md).
