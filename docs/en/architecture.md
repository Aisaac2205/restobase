# Architecture — Restobase

> 🇪🇸 Versión en español: [../es/architecture.md](../es/architecture.md)

## API — NestJS Modular Monolith

**Path:** `apps/api` | **Port:** `3000`

The API follows a **Modular Monolith** pattern: a single NestJS process split into well-bounded domain modules. Each module is self-contained (its own controller, service, DTOs and entities) and gets imported into `AppModule`. This layout makes it straightforward to extract a module into a microservice later without rewriting the internal interfaces.

### Domain modules (`src/modules/`)

| Module | Path | Responsibility |
|--------|------|----------------|
| `connections` | `src/modules/connections/` | CRUD for database connections (host, port, credentials, engine) |
| `backup` | `src/modules/backup/` | On-demand dump execution and streaming to the configured storage |
| `restore` | `src/modules/restore/` | Download a dump from the configured storage and restore it into the target database |
| `storage` | `src/modules/storage/` | Storage connections, R2/S3/Local providers, per-connection resolution (`StorageResolver`) and signed local downloads |
| `queue` | `src/modules/queue/` | Redis client and BullMQ asynchronous queue setup |
| `jobs` | `src/modules/jobs/` | Backup job lifecycle management |
| `cronjobs` | `src/modules/cronjobs/` | Scheduled backup definitions |
| `audit` | `src/modules/audit/` | Immutable log of every executed operation |

### Cross-cutting infrastructure

```
apps/api/src/
│
├── auth/                        # Authentication (Better Auth, cookie sessions)
│   ├── auth.config.ts           # Better Auth instance
│   ├── auth.controller.ts       # /api/auth/* catch-all handler
│   ├── auth.guard.ts            # BetterAuthGuard
│   ├── decorators/              # @CurrentUser, etc.
│   └── seeds/                   # Default admin seed on first boot
│
├── common/
│   ├── authorization/           # Permission map, PermissionsGuard, @RequirePermission, GET /api/me/permissions
│   ├── guards/                  # Auth guards
│   ├── interceptors/            # Logging, response transformation
│   ├── filters/                 # Centralized exception filters
│   └── decorators/              # Request decorators
│
├── config/
│   ├── database.config.ts       # TypeORM + PostgreSQL
│   ├── r2.config.ts             # Deprecated R2_* (only to create `R2 (legacy)`)
│   └── env.validation.ts        # Env validation with Joi
│
├── connections/                 # Seed script for initial connections
│
├── database/
│   ├── entities/                # TypeORM entities
│   ├── enums/                   # Domain enumerations
│   └── migrations/              # TypeORM migrations
│
├── health/
│   ├── health.controller.ts     # GET /health — liveness/readiness
│   └── health.module.ts
│
├── modules/                     # Domain modules (see table above)
│   ├── backup/
│   ├── restore/
│   ├── connections/
│   ├── jobs/
│   ├── cronjobs/
│   └── audit/
│
├── shared/
│   └── sse/                     # Server-Sent Events gateway
│
├── app.module.ts
└── main.ts
```

---

## Web — React + Vite Vertical Slice

**Path:** `apps/web` | **Dev port:** `5173` | **Production port:** `80` (nginx)

The frontend follows the **Vertical Slice** architecture: every screen (feature) is a self-contained unit. There is no global `components/` folder — only `shared/` for elements that are genuinely reusable across features.

### Features (`src/features/`)

| Feature | Path | Description |
|---------|------|-------------|
| `dashboard` | `src/features/dashboard/` | Overview: KPIs, dump duration per day, 90-day backup calendar, storage by connection, recent failures and connection status |
| `dumps` | `src/features/dumps/` | List, download and manually trigger backups |
| `restore` | `src/features/restore/` | Pick a dump and restore it into a target connection |
| `cronjobs` | `src/features/cronjobs/` | Create, toggle and edit automatic backup schedules |
| `connections` | `src/features/connections/` | Connection management (with connectivity test) |
| `audit` | `src/features/audit/` | Audit log with filters by date, user and operation type |

Each feature has this internal layout:

```
feature/
├── index.tsx          # Page component (lazy-loadable, default export)
├── types.ts           # Feature-local types (not shared)
├── components/        # Components exclusive to this screen
└── hooks/             # Data hooks and local logic
```

### Shared (`src/shared/`)

Truly reusable elements across features:

```
src/shared/
├── assets/         # Images, icons, static resources
├── components/     # Reusable UI components (Layout, Sidebar, etc.)
├── hooks/          # Generic hooks (useDebounce, usePagination, useSSE…)
├── lib/            # Pure utilities, HTTP client (axios), helpers
├── providers/      # Context providers (auth, theme, etc.)
├── styles/         # Global styles, design tokens, CSS reset
└── ui/             # Base UI primitives (buttons, inputs, badges…)
```

### Access control

The web app keeps no list of who may see what. The sidebar sections (`shared/lib/sections.ts`), the route guards (`ProtectedRoute feature="..."`) and the no-access screen (`features/auth/NoAccessPage.tsx`, route `/no-access`) are all driven by `usePermissions` (`shared/hooks/`), which reads `GET /api/me/permissions`. The API owns the permission map and enforces it; see [security-model.md](security-model.md#authorization-the-permission-map).

---

## Real-Time Updates with Server-Sent Events (SSE)

The API emits events from `src/shared/sse/` that the frontend consumes via the `useSSE` hook (`shared/hooks/`). This lets the UI track backup, restore and job state in real time without polling.

Each job has its own stream, `GET /api/backups/:id/stream` and `GET /api/restores/:id/stream`, backed by Redis rather than process memory:

- **Cross-replica**: the worker that runs a job appends each event to a capped list `sse:job:<id>:events` (the last 500), numbers it with the counter `sse:job:<id>:seq` and publishes it on the channel `sse:job:<id>`. Every API process holds one shared pattern subscription, so a browser connected to any replica receives the events of a job running on another one.
- **Replay**: a subscriber that connects late, or reconnects, first receives the stored history and then the live events, deduplicated by sequence number. After a Redis reconnect the history is read again so nothing published in between is lost.
- **Retention**: the history of a running job expires after 6 hours without events; once the job ends it stays replayable for 60 seconds.
- **Terminal events**: `completed` or `failed` closes the stream. A failed backup attempt that BullMQ will retry only sends a `log` event (`Intento N de M falló: … Reintentando...`); `failed` is sent after the final attempt, so the UI never reports a failure that the retry turns into a success.
- **Wire format**: the global response interceptor wraps every message, so each frame arrives as `{"data":{"type":…,"payload":…}}`; the web client accepts both the wrapped and the bare event.
- **Proxy**: the web's nginx serves `/api/(restores|backups)/:id/stream` from a dedicated location with buffering off and a long read timeout; without it, events would queue up until the response ends.

On the Dumps page, starting a backup shows a "queued" toast; the page then follows the job's stream and shows the completion (or failure) toast and refreshes the history when the stream reports the end, without a reload.

The hook handles:
- Initial connection and automatic reconnection on drops
- Dispatch of typed events to the matching features
- Cleanup on component unmount

---

## Asynchronous Queues and Background Processing (Redis + BullMQ)

Restobase processes compute-intensive database dumps and network transfers through BullMQ and Redis 7, fully decoupling execution from the HTTP request lifecycle.

### 1. Decoupled Job Lifecycle
Backup creation and database restore requests return immediately with an HTTP 202 Accepted status code. The API records the job in a PENDING state, publishes the payload to Redis, and delegates processing to dedicated workers. Clients observe real-time progress via Server-Sent Events.

### 2. Connection-Level Concurrency Isolation
Every job inspects active tasks for the target database. When an existing job is in a PENDING or RUNNING state for the same database, the API rejects the request with an HTTP 409 Conflict error to prevent lock contention and resource exhaustion.

### 3. Direct Multipart Streaming to Storage
With an R2 or S3 storage connection, native dump streams pipe directly into the bucket without staging intermediate files on local container storage. The stream processor divides data into 32MB chunks with four concurrent part uploads. If an error occurs or a user cancels the task, Restobase issues an immediate abort signal to delete incomplete parts in object storage. With a Local storage connection, the dump is written to each of its paths (temporary file, fsync, then rename).

### 4. Two-Stage Coordinated Purge
The purge process operates in two coordinated stages to prevent orphan files in cloud storage and inconsistent entries in the control database. First, Restobase issues the physical deletion command to the object storage bucket. Once the cloud provider confirms remote object removal, the platform purges the corresponding job record from the control database.

Rolling up comes first, in the same statement. Every delete of `backup_jobs` rows (retention, reconcile and failed-job hygiene) is one SQL statement that deletes the rows and adds their COMPLETED and FAILED counts, the size of the completed ones and the duration of each completed one to `backup_daily_rollups`, keyed by connection and UTC day. Because the delete and the rollup commit together, and `DELETE ... RETURNING` hands each row to exactly one statement, a row is rolled up exactly once even when two purges run at the same time. PENDING and RUNNING rows are deleted without being counted. `/jobs/analytics/daily` merges the live rows with the rollup, so its history, counts and percentiles survive a purge; storage-by-connection stays live-only because it tracks what is still stored. History purged before the rollup existed cannot be recovered.

### 5. Non-Destructive Dry-Run Simulation
To validate retention policies before executing irreversible deletions, Restobase supports dry-run simulation mode. This operation computes configured retention rules and reports the exact list of candidate dumps, their IDs, and the total storage volume to be reclaimed, without modifying or deleting any remote objects. The per-connection preview (`POST /maintenance/retention/:slug/preview`) accepts the policies currently on screen, so it simulates a configuration before it is saved. It lists the storage once for the whole connection and returns, per category, the exact count and size of what a run would delete plus only those deletable dumps, oldest first and capped at 50 (`totalCandidates` carries the exact number); a run always deletes the full set. Running the retention of a connection (`POST /maintenance/retention/:slug/run`) is asynchronous: it enqueues one job on the `retention` queue and answers `202` with `{ jobId }` (`503` when the queue is unavailable), a second request while that run is waiting or active returns the same job, and `GET /maintenance/retention/:slug/run/:jobId` reports its state and, once finished, the per-category result. `GET /maintenance/retention/:slug/run/:jobId/stream` (SSE) streams the progress (dumps deleted of total) and the final result while the job runs; the status endpoint stays the source of truth after a reload. The web app follows a run on its own screen, `/cleanup/retention/:slug`, which keeps the job id in the `job` URL parameter. On R2/S3, remote objects are removed with batched `DeleteObjects` requests (up to 1000 keys), and a database row is purged only when both its dump and its manifest were deleted.

### 6. Storage Capacity and Cloudflare R2 Limits
When a Cloudflare R2 storage connection is used, its generous free tier provides ten gigabytes of monthly storage at zero cost with zero egress bandwidth fees. In addition, it includes one million Class A write operations and ten million Class B read operations every month without charge.

The maximum individual object size supported by Cloudflare R2 is five terabytes. Restobase streams dumps using 32MB multipart parts, enabling single continuous archive streams of up to 320 GB without exceeding the ten thousand part ceiling of the S3 protocol.

For restores requiring local decompression and processing, the staging service validates that local storage maintains a safety margin of twenty percent above the dump size plus a minimum floor of 50 MB, blocking execution early if available disk space is insufficient to prevent disk exhaustion errors (ENOSPC).


