# Agent Guidelines — Restobase

Read [CONTRIBUTING.md](CONTRIBUTING.md) and [docs/en/conventions.md](docs/en/conventions.md) before making changes. When opening a PR, follow [.github/pull_request_template.md](.github/pull_request_template.md).

## Commits & Releases

- Use Conventional Commits **without scopes/parentheses** (`type: description`). Never write `fix(api): ...` or `feat(web): ...`.
- Merging to `main` runs Semantic Release (`.releaserc.json`) and publishes GHCR images when a release is triggered:
  - `feat:` (`minor`) — **only** for genuinely new user-visible functionality. Never use `feat:` to fix or improve an existing feature.
  - `fix:` (`patch`) — bug fixes and user-visible improvements or hardening of existing behavior.
  - `perf:` (`patch`) — performance improvements without API changes.
  - `feat!:` + `BREAKING CHANGE:` footer (`major`) — breaking changes.
  - `refactor:`, `chore:`, `docs:`, `build:`, `ci:`, `style:`, `test:` — no release.

## Engineering Standards

- **TypeScript**: Strict mode (`strict: true`) across all workspaces. Avoid `any`; prefer explicit domain types, discriminated unions, and `unknown` with narrowing. Keep DTOs validated with `class-validator` in `apps/api`.
- **React (`apps/web`)**:
  - Keep components modular and single-responsibility (SRP); extract stateful/fetching logic into custom `use*` hooks.
  - Avoid unnecessary `useEffect` for derived state or event-driven work; compute derived values during render.
  - Use stable entity IDs as React keys (never array indices for dynamic lists), prevent loading flicker on refetches (`keepPreviousData` where appropriate), and keep interactive controls accessible (keyboard, semantics, touch targets).
  - Keep `en` and `es` UI translations in sync; avoid hardcoded user-facing strings.
- **Cross-app invariants**:
  - Never import from `apps/api` inside `apps/web`.
  - Mirror backend enums (`apps/api/src/database/enums/`) in frontend union types (`apps/web/src/types/` or `features/<feature>/types.ts`) in the same PR.
  - Mirror authorization features in both `apps/api/src/common/authorization/permissions.ts` (`@RequirePermission`) and `apps/web/src/shared/lib/sections.ts` in the same PR.
- **Security & Env**: Never commit real secrets or `.env` files. Update `.env.example` and `docs/{en,es}/environment-variables.md` when adding or changing variables. Never weaken PROD restore guardrails or audit integrity.
- **Comments & Docs**: Avoid unnecessary inline comments — write self-documenting code and only comment non-obvious *why*s (e.g. security invariants or external constraints). Document new features or behavior changes in both `docs/en/` and `docs/es/` instead of adding comments that have to be maintained when logic changes.

## Verification

Run relevant checks before committing or opening a PR:

```bash
pnpm run lint
pnpm run typecheck
pnpm run test
pnpm run build
```

Run `pnpm run audit:production` whenever dependencies change. Report exact commands and results in the PR's `## Verification` section, noting any suite skipped locally (e.g., Postgres integration or E2E tests).
