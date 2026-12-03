<!--
PR Guidelines (for human contributors & AI agents)
- Write PR descriptions in English and keep them concise and factual.
- Remove any optional section that does not apply (e.g. Risk, Operational Notes, Notes).
- Commits & Release Rules (see docs/en/conventions.md and .releaserc.json):
  - Merging to `main` runs Semantic Release and publishes GHCR container images when a release is triggered.
  - Release-triggering types: `fix:` (patch), `perf:` (patch), `feat:` (minor — new user-visible capability), `feat!:` or `BREAKING CHANGE:` footer (major — always include the `BREAKING CHANGE:` trailer).
  - Non-release types: `chore:`, `docs:`, `refactor:`, `build:`, `ci:`, `style:`, `test:`.
  - STRICT RULE: Do NOT use scopes/parentheses in commit subjects (`fix: handle timeout`, NOT `fix(api): handle timeout`).
- Keep PRs focused on one deliverable unit (target <= 400 changed lines; if larger, briefly justify the size exception below).
-->

## Summary

<!-- Explain what changed and why. Group bullets by area (`apps/api`, `apps/web`, `apps/landing`, `e2e`, `docs`, `.github`) when spanning multiple areas. -->

-

## Risk & Operational Notes

<!-- Delete this section if low-risk / no operational impact. Otherwise call out:
- Database migrations (reversibility / `down()` behavior, data assumptions)
- Breaking changes or irreversible side effects (e.g. PROD guards, retention, restore flows)
- New or changed environment variables (`.env.example`, `docs/{en,es}/environment-variables.md`)
- Size exception rationale if the diff exceeds ~400 lines
-->

-

## Verification

<!-- List the exact commands run and their results (suites/tests passed). Explicitly note anything not run locally (e.g. Postgres integration tests or E2E left for CI). -->

- `pnpm run lint` —
- `pnpm run typecheck` —
- `pnpm run test` —
- `pnpm run build` —

## Notes

<!-- Optional: follow-ups, out-of-scope items, or chain/stack context if part of a multi-PR series. Delete if not needed. -->

## Checklist

- [ ] **Commits & Release**: Commits follow Conventional Commits **without scopes** (`type: description`), and release impact (`fix:` / `perf:` / `feat:` / `BREAKING CHANGE:`) is intentional.
- [ ] **Cross-app contracts** *(if applicable)*: Backend enums (`apps/api/src/database/enums/`) are mirrored in frontend types (`apps/web/src/types/` or `features/<feature>/types.ts`), and new permissions are synced in `apps/api/src/common/authorization/permissions.ts` (`@RequirePermission`) and `apps/web/src/shared/lib/sections.ts`.
- [ ] **Env & Secrets** *(if applicable)*: No real secrets or `.env` files committed; `.env.example` and `docs/{en,es}/environment-variables.md` updated.
- [ ] **Migrations** *(if applicable)*: TypeORM migration includes a working `down()` path and was verified.
- [ ] **Docs** *(if applicable)*: Relevant docs updated in both `docs/en/` and `docs/es/`.
- [ ] **CI Parity**: Local lint, typecheck, tests, and build pass (plus `pnpm run audit:production` if dependencies changed).
