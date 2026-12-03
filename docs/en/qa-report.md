# QA & End-to-End Testing Overview — Restobase

> 🇪🇸 Versión en español: [../es/qa-report.md](../es/qa-report.md)

This document summarizes how Restobase is verified end-to-end using [Playwright](https://playwright.dev) against a hermetic Docker Compose stack, alongside the repository's unit test suites.

For full Playwright configuration, CLI options, and troubleshooting, see [e2e-testing.md](e2e-testing.md). For white-box unit test coverage, see [testing-coverage.md](testing-coverage.md).

---

## Testing Layers

Restobase combines two complementary testing layers:

| Layer | Approach | Tools | Command | Scope |
|-------|----------|-------|---------|-------|
| **End-to-End (E2E)** | Black-box | Playwright (`@restobase/e2e`) + Docker Compose | `pnpm test:e2e` | HTTP API contracts, real Chromium UI journeys, and full PostgreSQL/MySQL backup & restore pipelines |
| **Performance (opt-in)** | Black-box benchmark | Playwright (`e2e/tests/perf`) | `pnpm test:e2e:perf` | Backup/restore throughput, BullMQ queue concurrency, cold page loads, and API latency |
| **Unit & Integration** | White-box | Jest (`apps/api`), Vitest (`apps/web`, `apps/landing`) | `pnpm test`, `pnpm test:coverage` | Isolated business logic, guards, repositories, React hooks/components, and code coverage |

---

## Hermetic E2E Environment

E2E tests run against a self-contained production-like stack defined in `docker-compose.e2e.yml` and configured via `.env.e2e` (copied from `.env.e2e.example`):

| Service | Role |
|---------|------|
| `api` | Restobase NestJS API (production image build) |
| `web` | Restobase React app served by nginx (`http://localhost:5173`) |
| `db` | Restobase control database (`postgres:16-alpine`) |
| `redis` | BullMQ queues (`redis:7-alpine`) |
| `db-test-pg` | Target PostgreSQL instance for backup & restore specs (`postgres:18-alpine`, overridable via `E2E_PG_IMAGE`) |
| `db-test-mysql` | Target MySQL instance for backup & restore specs (`mysql:8.0`) |
| `minio` & `minio-init` | Local S3-compatible object storage standing in for Cloudflare R2 via `R2_ENDPOINT` |

Because the stack uses isolated Compose naming (`restobase-e2e`), local MinIO, and test-only credentials from `.env.e2e.example`, it requires no cloud account or real secrets and leaves no data behind once torn down.

---

## E2E Suite Structure (`e2e/`)

Playwright splits the functional suite into four projects:

| Project | Folder | What it verifies |
|---------|--------|------------------|
| `setup` | `e2e/tests/setup` | Signs in once and persists `storageState` for subsequent specs |
| `api` | `e2e/tests/api` | Authentication, RBAC (`401`/`403`), connections CRUD and password redaction, cronjobs, error envelopes, and read-only contracts |
| `pipeline` | `e2e/tests/pipeline` | Real PostgreSQL and MySQL backups and restores end-to-end: dump download, SHA-256 verification, manifest validation, dry runs, `PROD` restore refusal, failure handling, and full data integrity checks |
| `ui-chromium` | `e2e/tests/ui` | Login, sidebar navigation and role-based access, connections management, dashboard, and triggering backups from the Dumps screen in Chromium |

---

## How to Run End-to-End Tests

Requirements: Node.js (`>=22.23.5 <23`, pinned in `.nvmrc`), `pnpm` 10+, Docker with Compose, and free local ports `5173`, `3000`, `5435`, `3307`, `9000`, and `9001`.

Run from the repository root:

| Step / Goal | Command | Notes |
|-------------|---------|-------|
| 1. Create local E2E config (once) | `cp .env.e2e.example .env.e2e` | Uses test-only credentials; git-ignored |
| 2. Install workspace dependencies | `pnpm install` | Installs `@restobase/e2e` and Playwright |
| 3. Install Chromium for Playwright (once) | `pnpm e2e:install` | Downloads the Chromium binary used by UI specs |
| 4. Build and start the E2E stack | `pnpm docker:e2e` | Builds production images and waits until all services are healthy |
| 5. Run the functional E2E suite | `pnpm test:e2e` | Executes `setup`, `api`, `pipeline`, and `ui-chromium` |
| 6. Stop and clean up the E2E stack | `pnpm docker:e2e:down` | Removes containers, volumes, and networks |

### Additional E2E Commands

| Goal | Command |
|------|---------|
| Open the HTML report of the last run | `pnpm test:e2e:report` |
| Run with full traces and screenshots for every test | `pnpm test:e2e:evidence` (open with `pnpm test:e2e:evidence:report`) |
| Run the opt-in performance benchmark suite | `pnpm test:e2e:perf` (results written to `e2e/perf-results/`) |
| Run unit tests and coverage (no Docker needed) | `pnpm test`, `pnpm test:coverage` |

---

## Scope & Limitations

- **Browser coverage**: UI specs currently target Chromium only.
- **Object storage**: Local MinIO replaces Cloudflare R2 during E2E runs, so R2-specific behavior and cloud network latency are excluded unless `R2_ENDPOINT` is pointed at a real bucket.
- **CI execution**: Unit/integration tests, lint, typecheck, audit, and build run in GitHub Actions; the Docker-based E2E suite is run on demand locally.
