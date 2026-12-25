# Upgrading between major versions

> 🇪🇸 Versión en español: [../es/upgrading.md](../es/upgrading.md)

What to do before moving to a new major version. For the commands of any upgrade and how to roll back, see [deployment-self-host.md](deployment-self-host.md#upgrading-and-rolling-back).

---

## From 1.x to 2.0

2.0 no longer reads the `R2_*` environment variables. Backup storage comes only from the connections on the **Storage** page, which exist since 1.62.0.

### What do I need to do?

| Your install | Before upgrading |
|--------------|------------------|
| Never used `R2_*` | Nothing |
| Runs 1.62.0 or later and has started with `R2_*` set | Run the [check](#1-check-your-backups), then upgrade |
| Runs a version older than 1.62.0 with `R2_*` | [Go through the latest 1.x](#2-go-through-the-latest-1x-if-the-check-is-not-0) first |

### 1. Check your backups

On 1.62.0 or later, count the completed backups that have no storage connection:

```bash
docker compose exec -T db sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -At' <<'SQL'
SELECT count(*) FROM backup_jobs
WHERE status = 'completed' AND "fileKey" IS NOT NULL AND "storageConnectionId" IS NULL;
SQL
```

`0` means you can upgrade. Outside Docker Compose, run the same query against the control database. If it fails because `storageConnectionId` does not exist, the install is older than 1.62.0.

### 2. Go through the latest 1.x if the check is not 0

1. [Back up the control database](deployment-self-host.md#upgrading-and-rolling-back).
2. Keep `R2_ACCOUNT_ID` (or `R2_ENDPOINT`), `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY` and `R2_BUCKET_NAME` set. If one is missing, the log says `R2_* not configured` and nothing is linked.
3. Start the latest 1.x release (1.63.2 or later) once. At boot it creates the `R2 (legacy)` storage connection from those variables and links the earlier backups to it. The log says `Pinned N backup job(s) to storage connection …`.
4. In **Storage**, run **Test connection** on `R2 (legacy)`.
5. Repeat the check. It must answer `0`.

### 3. Upgrade

1. Wait until no backup or restore is running.
2. Back up the control database and deploy 2.0, API and Web together.
3. Delete the `R2_*` variables. 2.0 ignores them, so they do no harm if they stay a while.

On Railway, a service that follows `main` deploys 2.0 by itself when it is released. If yours is older than 1.62.0 or its check is not `0`, turn off auto-deploy and deploy 1.63.2 first (for example, from a branch created at the `v1.63.2` tag).

### If the API does not start and says `Cannot upgrade`

```text
Cannot upgrade: 2 completed backup(s) have no storage connection, and this version no longer reads the R2_* variables.
```

Those backups would be impossible to download or restore in 2.0, so the upgrade stopped before changing the database. Failed backups never cause it. Nothing needs to be restored: set the version back to the latest 1.x and continue from [step 2](#2-go-through-the-latest-1x-if-the-check-is-not-0).

### If you call the API directly

| In 1.x | In 2.0 |
|--------|--------|
| `GET /api/backups/r2` | `GET /api/backups/stored` |
| `GET /api/backups/r2/enriched` | `GET /api/backups/stored/enriched` |
| `POST /api/restores` with only `storageKey` | `storageConnectionId` is required with `storageKey`; without it the answer is 400 |

A restore by `sourceBackupId` does not change.
