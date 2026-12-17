import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
  Optional,
  ServiceUnavailableException,
} from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { InjectQueue } from '@nestjs/bullmq';
import { Observable } from 'rxjs';
import { Job, Queue } from 'bullmq';
import { DataSource, Repository } from 'typeorm';
import { BackupService } from '../backup/backup.service';
import { BackupRepository } from '../backup/backup.repository';
import { StorageProvider } from '../backup/storage-provider.interface';
import { StorageObject } from '../backup/interfaces/storage-object.interface';
import { SseEvent, SseService } from '../../shared/sse/sse.service';
import { RestoreRepository } from '../restore/restore.repository';
import { ConnectionsService } from '../connections/connections.service';
import { StoredDump } from '../backup/interfaces/stored-dump.interface';
import { ListedStorage, StorageResolver } from '../storage/storage-resolver.service';
import { ManualRetentionSettingEntity } from '../../database/entities/manual-retention-setting.entity';
import { ConnectionRetentionPolicyEntity } from '../../database/entities/connection-retention-policy.entity';
import { BackupCategory } from '../../database/enums/backup-category.enum';
import { Environment } from '../../database/enums/environment.enum';
import { JobStatus } from '../../database/enums/job-status.enum';
import { CleanupParamsDto } from './dto/cleanup-params.dto';
import { UpdateManualRetentionDto } from './dto/update-manual-retention.dto';
import {
  CleanupError,
  CleanupPreview,
  CleanupResult,
  ConnectionRetentionPolicy,
  ConnectionRetentionPolicyInput,
  DryRunCandidate,
  RetentionPolicy,
  RetentionPreviewItem,
  RetentionRunItem,
  RetentionRunState,
  RetentionRunStatus,
} from './interfaces/retention.interface';
import {
  StorageCategoryUsage,
  StorageConnectionUsage,
  StorageOverview,
  StorageUsage,
} from './interfaces/storage.interface';
import {
  DbHygienePreview,
  DbHygieneResult,
} from './interfaces/db-hygiene.interface';
import {
  OrphanDump,
  ReconcilePreview,
  ReconcileResult,
  StaleDbRow,
  StoredObjectRef,
} from './interfaces/reconcile.interface';
import {
  RETENTION_JOB_NAME,
  RETENTION_PREVIEW_CANDIDATE_LIMIT,
  RETENTION_QUEUE_NAME,
  RETENTION_RUN_JOB_NAME,
  RETENTION_SWEEP_CRON,
  nextRetentionSweepAt,
  retentionRunJobId,
  retentionRunSseId,
} from './maintenance.constants';

const BYTES_PER_MB = 1024 * 1024;

interface DryRun {
  candidates: DryRunCandidate[];
  items: StoredDump[];
  protectedCount: number;
  totalBytes: number;
}
const MS_PER_DAY = 24 * 60 * 60 * 1000;
const MANUAL_SWEEP_LOCK_ID = 778_716_811;
/** How long a finished run job stays readable for status polling. */
const RUN_JOB_RETENTION_SECONDS = 3600;
/** Dumps deleted per round: bounds each storage request and sets the progress granularity. */
const PRUNE_CHUNK_SIZE = 500;

/**
 * Dumps a pending or running restore still has to read. `exact` holds
 * `<storageConnectionId>:<key>`; `anyStorage` holds keys whose storage is not
 * known (restores and backups from before storage connections), protected in
 * every storage.
 */
interface InUseDumps {
  exact: Set<string>;
  anyStorage: Set<string>;
}

const storageRef = (storageConnectionId: string, key: string) => `${storageConnectionId}:${key}`;

/** Every object of one storage connection, split into dumps and manifests. */
interface StorageListing {
  storage: ListedStorage;
  dumps: StorageObject[];
  dumpKeys: Set<string>;
  manifestKeys: Set<string>;
  modifiedAt: Map<string, Date>;
}

@Injectable()
export class MaintenanceService {
  private readonly logger = new Logger(MaintenanceService.name);

  constructor(
    private readonly backupService: BackupService,
    private readonly backupRepository: BackupRepository,
    private readonly storageResolver: StorageResolver,
    private readonly restoreRepository: RestoreRepository,
    private readonly connectionsService: ConnectionsService,
    @InjectRepository(ManualRetentionSettingEntity)
    private readonly manualRetentionRepo: Repository<ManualRetentionSettingEntity>,
    @InjectRepository(ConnectionRetentionPolicyEntity)
    private readonly retentionPolicyRepo: Repository<ConnectionRetentionPolicyEntity>,
    @InjectDataSource()
    private readonly dataSource: DataSource,
    @Optional()
    private readonly sseService?: SseService,
    @Optional()
    @InjectQueue(RETENTION_QUEUE_NAME)
    private readonly retentionQueue?: Queue,
  ) {}

  // --- Ad-hoc cleanup (manual UI) -----------------------------------------

  async previewCleanup(params: CleanupParamsDto): Promise<CleanupPreview> {
    this.assertHasCriterion(params);
    const dryRun = await this.computeDryRun(params.connectionSlug, params.category, params);
    return this.toPreview(dryRun);
  }

  async runCleanup(params: CleanupParamsDto): Promise<CleanupResult> {
    this.assertHasCriterion(params);
    return this.prune(params.connectionSlug, params.category, params);
  }

  // --- Automatic retention (cronjobs / sweeper) ---------------------------

  /**
   * Applies a retention policy to one connection + category. Used by the cron
   * after each scheduled backup and by the manual sweeper. No-op (returns an
   * empty result) when the policy has no criteria.
   */
  async applyRetention(
    connectionSlug: string,
    category: BackupCategory,
    policy: RetentionPolicy,
  ): Promise<CleanupResult> {
    if (!this.hasCriterion(policy)) {
      return { deleted: 0, freedMb: 0, errors: [] };
    }
    return this.prune(connectionSlug, category, policy);
  }

  // --- Global manual-dump retention + daily sweeper -----------------------

  /** When the next automatic retention sweep runs (ISO, UTC). */
  getRetentionSchedule(): { nextRunAt: string } {
    return { nextRunAt: nextRetentionSweepAt(new Date()).toISOString() };
  }

  /** Current global manual-dump retention policy (transient default if unset). */
  async getManualRetention(): Promise<ManualRetentionSettingEntity> {
    const existing = await this.manualRetentionRepo.findOne({ where: { id: 1 } });
    return (
      existing ??
      this.manualRetentionRepo.create({
        id: 1,
        enabled: false,
        keepLast: null,
        maxAgeDays: null,
        maxTotalSizeMb: null,
      })
    );
  }

  /** Full-replace of the global manual-dump retention policy (singleton row). */
  async updateManualRetention(
    dto: UpdateManualRetentionDto,
  ): Promise<ManualRetentionSettingEntity> {
    const entity = this.manualRetentionRepo.create({
      id: 1,
      enabled: dto.enabled ?? false,
      keepLast: dto.keepLast ?? null,
      maxAgeDays: dto.maxAgeDays ?? null,
      maxTotalSizeMb: dto.maxTotalSizeMb ?? null,
    });
    return this.manualRetentionRepo.save(entity);
  }

  /**
   * Daily sweep: applies every per-connection retention policy (all
   * categories), so dumps get pruned even when their cronjob did not run.
   * Guarded by a pg advisory lock so only one replica runs it; wrapped so a
   * failure never crashes the process.
   */
  @Cron(RETENTION_SWEEP_CRON, { timeZone: 'UTC' })
  async sweepRetention(): Promise<void> {
    try {
      const queryRunner = this.dataSource.createQueryRunner();
      try {
        await queryRunner.connect();
        const lock = await this.dataSource.query<Array<{ acquired: boolean }>>(
          'SELECT pg_try_advisory_lock($1) AS acquired',
          [MANUAL_SWEEP_LOCK_ID],
          queryRunner,
        );
        if (!lock[0]?.acquired) return;

        try {
          const connections = await this.connectionsService.findAll(Environment.PROD);

          const slugById = new Map(connections.map((c) => [c.id, c.slug]));
          const policies = (await this.retentionPolicyRepo.find()).filter(
            (p) => p.retentionDays != null && slugById.has(p.connectionId),
          );

          for (const { connectionId, category, retentionDays } of policies) {
            const connectionSlug = slugById.get(connectionId) as string;
            const policy: RetentionPolicy = { maxAgeDays: retentionDays as number };
            try {
              if (this.retentionQueue) {
                await this.retentionQueue.add(
                  RETENTION_JOB_NAME,
                  { connectionSlug, category, policy },
                  { removeOnComplete: true },
                );
              } else {
                const result = await this.applyRetention(connectionSlug, category, policy);
                if (result.deleted > 0) {
                  this.logger.log(
                    `Retention sweep "${connectionSlug}" (${category}): pruned ${result.deleted} (${result.freedMb} MB)`,
                  );
                }
              }
            } catch (error) {
              const message = error instanceof Error ? error.message : String(error);
              this.logger.warn(
                `Retention sweep failed for "${connectionSlug}" (${category}): ${message}`,
              );
            }
          }
        } finally {
          try {
            const unlockResult = await this.dataSource.query<Array<{ released: boolean }>>(
              'SELECT pg_advisory_unlock($1) AS released',
              [MANUAL_SWEEP_LOCK_ID],
              queryRunner,
            );
            if (!unlockResult?.[0]?.released) {
              this.logger.error('Retention sweep advisory lock release failed');
            }
          } catch (error) {
            const message = error instanceof Error ? error.message : String(error);
            this.logger.error(`Retention sweep advisory lock release failed: ${message}`);
          }
        }
      } finally {
        await queryRunner.release();
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.logger.error(`sweepRetention crashed: ${message}`);
    }
  }

  // --- Per-connection retention policy ------------------------------------

  async getRetentionPolicy(
    connectionSlug: string,
    category: BackupCategory,
  ): Promise<ConnectionRetentionPolicy | null> {
    const connection = await this.connectionsService.findBySlug(connectionSlug);
    if (!connection) return null;

    const row = await this.retentionPolicyRepo.findOne({
      where: { connectionId: connection.id, category },
    });

    if (!row) return null;
    return { category: row.category, retentionDays: row.retentionDays };
  }

  async getRetentionPolicies(
    connectionSlug: string,
  ): Promise<ConnectionRetentionPolicy[]> {
    const connection = await this.connectionsService.findBySlug(connectionSlug);
    if (!connection) {
      throw new BadRequestException(`Connection "${connectionSlug}" not found`);
    }

    const rows = await this.retentionPolicyRepo.find({
      where: { connectionId: connection.id },
    });

    return rows.map((r) => ({
      category: r.category,
      retentionDays: r.retentionDays,
    }));
  }

  async updateRetentionPolicies(
    connectionSlug: string,
    policies: ConnectionRetentionPolicyInput[],
  ): Promise<ConnectionRetentionPolicy[]> {
    const connection = await this.connectionsService.findBySlug(connectionSlug);
    if (!connection) {
      throw new BadRequestException(`Connection "${connectionSlug}" not found`);
    }

    const validCategories = Object.values(BackupCategory);
    for (const p of policies) {
      if (!validCategories.includes(p.category)) {
        throw new BadRequestException(`Invalid category: ${p.category}`);
      }
      if (p.retentionDays != null && (!Number.isInteger(p.retentionDays) || p.retentionDays < 1)) {
        throw new BadRequestException(
          `retentionDays for ${p.category} must be an integer >= 1 or null`,
        );
      }
    }

    // Remove existing policies for this connection.
    await this.retentionPolicyRepo.delete({ connectionId: connection.id });

    // Insert new ones (only those with a value; null means keep forever → no row).
    const toInsert = policies
      .filter((p) => p.retentionDays != null)
      .map((p) =>
        this.retentionPolicyRepo.create({
          connectionId: connection.id,
          category: p.category,
          retentionDays: p.retentionDays,
        }),
      );

    if (toInsert.length > 0) {
      await this.retentionPolicyRepo.save(toInsert);
    }

    return this.getRetentionPolicies(connectionSlug);
  }

  /**
   * Dry run of the per-connection retention. When `policies` is given it
   * simulates that (unsaved) configuration; otherwise the saved one.
   */
  async previewRetentionForConnection(
    connectionSlug: string,
    postedPolicies?: ConnectionRetentionPolicyInput[],
  ): Promise<RetentionPreviewItem[]> {
    let policies: ConnectionRetentionPolicyInput[];
    if (postedPolicies) {
      const connection = await this.connectionsService.findBySlug(connectionSlug);
      if (!connection) {
        throw new BadRequestException(`Connection "${connectionSlug}" not found`);
      }
      policies = postedPolicies;
    } else {
      policies = await this.getRetentionPolicies(connectionSlug);
    }
    const plan = await this.planConnectionRetention(connectionSlug, policies);

    return plan.map(({ category, dryRun }) => {
      // Only what a run would delete, oldest first; kept-in-window rows are not candidates.
      const deletable = dryRun.candidates
        .filter((candidate) => !candidate.isProtected)
        .sort((a, b) => a.lastModified.localeCompare(b.lastModified));
      return {
        category,
        count: dryRun.items.length,
        totalSizeMb: this.bytesToMb(dryRun.totalBytes),
        totalBytes: dryRun.totalBytes,
        protectedCount: dryRun.protectedCount,
        candidates: deletable.slice(0, RETENTION_PREVIEW_CANDIDATE_LIMIT),
        totalCandidates: deletable.length,
      };
    });
  }

  /**
   * Dry runs of every configured category of a connection. Storage is listed once
   * for the whole `<slug>/` prefix and the in-use and job lookups are shared,
   * instead of one listing and one set of queries per category.
   */
  private async planConnectionRetention(
    connectionSlug: string,
    policies: ConnectionRetentionPolicyInput[],
  ): Promise<{ category: BackupCategory; dryRun: DryRun }[]> {
    const configured = policies.filter((policy) => policy.retentionDays != null);
    if (configured.length === 0) return [];

    const connection = await this.connectionsService.findBySlug(connectionSlug);
    if (!connection) {
      throw new BadRequestException(`Connection "${connectionSlug}" not found`);
    }

    // Every storage, listed once for the whole `<slug>/` prefix. The policy
    // applies to the connection's dumps as one timeline, wherever they live.
    const dumps = await this.backupService.listConnectionDumps(connection, `${connection.slug}/`);
    const dumpsByCategory = new Map<string, StoredDump[]>();
    for (const dump of dumps) {
      // Newest first overall, so each category stays newest first (the floor keeps the newest).
      const list = dumpsByCategory.get(dump.category) ?? [];
      list.push(dump);
      dumpsByCategory.set(dump.category, list);
    }

    const wanted = configured.flatMap((policy) => dumpsByCategory.get(policy.category) ?? []);
    const inUse = await this.getInUseDumps();
    const dbJobs =
      wanted.length > 0
        ? await this.backupRepository.findByFileKeys(wanted.map((d) => d.key))
        : [];
    const jobByFileKey = new Map(dbJobs.map((j) => [j.fileKey, j.id]));

    return configured.map((policy) => ({
      category: policy.category,
      dryRun: this.evaluateDryRun(
        dumpsByCategory.get(policy.category) ?? [],
        { maxAgeDays: policy.retentionDays as number },
        inUse,
        jobByFileKey,
      ),
    }));
  }


  /**
   * Runs the saved retention of every configured category. `onProgress`
   * reports dumps handled so far of the total to delete (first call is 0/total).
   */
  async runRetentionForConnection(
    connectionSlug: string,
    onProgress?: (processed: number, total: number) => void,
  ): Promise<RetentionRunItem[]> {
    const policies = await this.getRetentionPolicies(connectionSlug);

    // Plan every category first so the total is known before deleting anything.
    const planned = await this.planConnectionRetention(connectionSlug, policies);
    const plan = planned.map(({ category, dryRun }) => ({ category, items: dryRun.items }));

    const total = plan.reduce((sum, entry) => sum + entry.items.length, 0);
    let processed = 0;
    onProgress?.(0, total);

    const results: RetentionRunItem[] = [];
    for (const { category, items } of plan) {
      const result = await this.deleteItems(items, (count) => {
        processed += count;
        onProgress?.(processed, total);
      });
      results.push({
        category,
        deleted: result.deleted,
        freedMb: result.freedMb,
        errors: result.errors.length,
      });
    }

    return results;
  }

  /**
   * Enqueues the retention run of one connection. The job id is deterministic,
   * so a request while a run is waiting/active returns that same job instead
   * of starting a second one. Requires the queue: it never runs inline (the
   * HTTP request must not outlive the proxy timeout).
   */
  async startRetentionRun(connectionSlug: string): Promise<{ jobId: string }> {
    const queue = this.requireRetentionQueue();
    const jobId = retentionRunJobId(connectionSlug);

    const existing = await queue.getJob(jobId);
    if (existing) {
      const state = await existing.getState();
      if (state !== 'completed' && state !== 'failed') {
        return { jobId };
      }
      // Finished runs keep their id (for status polling): drop it so a new run can start.
      await existing.remove();
    }

    const job = await queue.add(
      RETENTION_RUN_JOB_NAME,
      { connectionSlug },
      {
        jobId,
        removeOnComplete: { age: RUN_JOB_RETENTION_SECONDS },
        removeOnFail: { age: RUN_JOB_RETENTION_SECONDS },
      },
    );
    // Known to the stream before the worker picks it up, so a subscriber waits.
    this.sseService?.register(retentionRunSseId(jobId, job.timestamp));
    return { jobId: job.id ?? jobId };
  }

  /** Live events (progress, completed with result, failed) of a run. */
  async streamRetentionRun(
    connectionSlug: string,
    jobId: string,
  ): Promise<Observable<SseEvent>> {
    const job = await this.findRunJob(connectionSlug, jobId);
    if (!this.sseService) {
      throw new ServiceUnavailableException('Event stream is unavailable');
    }
    return this.sseService.subscribe(retentionRunSseId(jobId, job.timestamp));
  }

  async getRetentionRunStatus(
    connectionSlug: string,
    jobId: string,
  ): Promise<RetentionRunStatus> {
    const job = await this.findRunJob(connectionSlug, jobId);

    const rawState = await job.getState();
    const state: RetentionRunState =
      rawState === 'completed' || rawState === 'failed' || rawState === 'active'
        ? rawState
        : 'waiting';

    if (state === 'completed') {
      return { jobId, state, result: job.returnvalue as RetentionRunItem[] };
    }
    if (state === 'failed') {
      return { jobId, state, error: job.failedReason };
    }
    return { jobId, state };
  }

  private async findRunJob(connectionSlug: string, jobId: string): Promise<Job> {
    const job = await this.requireRetentionQueue().getJob(jobId);
    if (
      !job ||
      job.name === RETENTION_JOB_NAME ||
      (job.data as { connectionSlug?: string })?.connectionSlug !== connectionSlug
    ) {
      throw new NotFoundException(`Retention run "${jobId}" not found`);
    }
    return job;
  }

  private requireRetentionQueue(): Queue {
    if (!this.retentionQueue) {
      throw new ServiceUnavailableException('Retention queue is unavailable');
    }
    return this.retentionQueue;
  }

  // --- Storage overview ---------------------------------------------------

  /**
   * Aggregates dump usage by connection, category and storage connection,
   * across every storage that can be listed. Read-only.
   */
  async getStorageOverview(): Promise<StorageOverview> {
    const { listings, unreachableStorages } = await this.listEveryStorage();
    const dumps = listings.flatMap((listing) => listing.dumps);

    const connections = await this.connectionsService.findAll();
    const nameBySlug = new Map(connections.map((c) => [c.slug, c.name]));

    const byConn = new Map<
      string,
      { count: number; bytes: number; oldest: number | null }
    >();
    const byCat = new Map<string, { count: number; bytes: number }>();
    let totalBytes = 0;

    for (const obj of dumps) {
      const [slug, category] = obj.key.split('/');
      if (!slug || !category) continue;
      totalBytes += obj.size;

      const conn = byConn.get(slug) ?? { count: 0, bytes: 0, oldest: null };
      conn.count += 1;
      conn.bytes += obj.size;
      const ts = obj.lastModified.getTime();
      conn.oldest = conn.oldest === null ? ts : Math.min(conn.oldest, ts);
      byConn.set(slug, conn);

      const cat = byCat.get(category) ?? { count: 0, bytes: 0 };
      cat.count += 1;
      cat.bytes += obj.size;
      byCat.set(category, cat);
    }

    const byConnection: StorageConnectionUsage[] = [...byConn.entries()]
      .map(([slug, v]) => ({
        connectionSlug: slug,
        connectionName: nameBySlug.get(slug) ?? slug,
        count: v.count,
        sizeMb: this.bytesToMb(v.bytes),
        oldest: v.oldest === null ? null : new Date(v.oldest).toISOString(),
      }))
      .sort((a, b) => b.sizeMb - a.sizeMb);

    const byCategory: StorageCategoryUsage[] = [...byCat.entries()]
      .map(([category, v]) => ({
        category: category as BackupCategory,
        count: v.count,
        sizeMb: this.bytesToMb(v.bytes),
      }))
      .sort((a, b) => b.sizeMb - a.sizeMb);

    const byStorage: StorageUsage[] = listings.map(({ storage, dumps: stored }) => ({
      storageConnectionId: storage.storageConnectionId,
      storageName: storage.name,
      storageColor: storage.color,
      count: stored.length,
      sizeMb: this.bytesToMb(stored.reduce((sum, obj) => sum + obj.size, 0)),
    }));

    return {
      totalDumps: dumps.length,
      totalSizeMb: this.bytesToMb(totalBytes),
      byConnection,
      byCategory,
      byStorage,
      unreachableStorages,
    };
  }

  /**
   * Lists every readable storage connection in full. One that cannot be listed
   * is logged and reported by name instead of failing the whole operation.
   */
  private async listEveryStorage(): Promise<{
    listings: StorageListing[];
    unreachableStorages: string[];
  }> {
    const storages = await this.storageResolver.resolveActive();
    const results = await Promise.allSettled(storages.map((storage) => storage.provider.list()));
    const listings: StorageListing[] = [];
    const unreachableStorages: string[] = [];
    results.forEach((result, index) => {
      const storage = storages[index];
      if (result.status === 'rejected') {
        const message = result.reason instanceof Error ? result.reason.message : String(result.reason);
        this.logger.warn(`Could not list storage "${storage.name}": ${message}`);
        unreachableStorages.push(storage.name);
        return;
      }
      const dumps = result.value.filter((obj) => obj.key.endsWith('.dump'));
      listings.push({
        storage,
        dumps,
        dumpKeys: new Set(dumps.map((obj) => obj.key)),
        manifestKeys: new Set(
          result.value.filter((obj) => obj.key.endsWith('.manifest.json')).map((obj) => obj.key),
        ),
        modifiedAt: new Map(result.value.map((obj) => [obj.key, obj.lastModified])),
      });
    });
    return { listings, unreachableStorages };
  }

  // --- DB hygiene (prune FAILED job rows) ---------------------------------

  async previewDbHygiene(olderThanDays: number): Promise<DbHygienePreview> {
    const cutoff = new Date(Date.now() - olderThanDays * MS_PER_DAY);
    const failedCount = await this.backupRepository.countFailedOlderThan(cutoff);
    return { failedCount };
  }

  async runDbHygiene(olderThanDays: number): Promise<DbHygieneResult> {
    const cutoff = new Date(Date.now() - olderThanDays * MS_PER_DAY);
    const deleted = await this.backupRepository.deleteFailedOlderThan(cutoff);
    return { deleted };
  }

  // --- Reconciliation (storage <-> DB drift) ------------------------------

  /**
   * Detects drift between every storage connection and the DB. Read-only.
   * - staleDbRows: COMPLETED rows whose dump is gone from the storage they are
   *   pinned to. A row whose storage was not listed (unreachable, retired,
   *   local, or unknown) is never judged stale.
   * - orphanManifests: manifests with no dump sibling in the same storage.
   * - orphanDumps: dumps with no DB row (hasManifest = restorable vs junk).
   * - unreachableStorages: storages left out because they could not be listed.
   */
  async reconcilePreview(): Promise<ReconcilePreview> {
    // Snapshot DB rows BEFORE listing storages so a backup that finishes
    // mid-reconcile is never misclassified as a stale DB row (absent from an
    // older listing).
    const snapshotAt = new Date();
    const { data: jobs } = await this.backupRepository.findAll();
    const { listings, unreachableStorages } = await this.listEveryStorage();
    const listed = new Map(listings.map((l) => [l.storage.storageConnectionId, l]));
    const isSettled = (date: Date | undefined): boolean =>
      date !== undefined && date.getTime() <= snapshotAt.getTime();

    const jobFileKeys = new Set(
      jobs
        .map((j) => j.fileKey)
        .filter((key): key is string => key !== null),
    );

    const staleDbRows: StaleDbRow[] = [];
    for (const job of jobs) {
      if (job.status !== JobStatus.COMPLETED || !job.fileKey || !job.storageConnectionId) continue;
      if (job.completedAt != null && job.completedAt.getTime() > snapshotAt.getTime()) continue;
      const listing = listed.get(job.storageConnectionId);
      if (listing && !listing.dumpKeys.has(job.fileKey)) {
        staleDbRows.push({
          id: job.id,
          fileKey: job.fileKey,
          storageConnectionId: job.storageConnectionId,
        });
      }
    }

    const orphanDumps: OrphanDump[] = [];
    const orphanManifests: StoredObjectRef[] = [];
    for (const { storage, dumpKeys, manifestKeys, modifiedAt } of listings) {
      const ref = (key: string): StoredObjectRef => ({
        key,
        storageConnectionId: storage.storageConnectionId,
        storageName: storage.name,
      });
      for (const key of dumpKeys) {
        if (jobFileKeys.has(key) || !isSettled(modifiedAt.get(key))) continue;
        orphanDumps.push({
          ...ref(key),
          hasManifest: manifestKeys.has(key.replace(/\.dump$/, '.manifest.json')),
        });
      }
      for (const key of manifestKeys) {
        if (dumpKeys.has(key.replace(/\.manifest\.json$/, '.dump'))) continue;
        if (isSettled(modifiedAt.get(key))) orphanManifests.push(ref(key));
      }
    }

    return { staleDbRows, orphanManifests, orphanDumps, unreachableStorages };
  }

  /**
   * Cleans only the unambiguously-safe drift: stale DB rows, orphan manifests,
   * and orphan dumps WITHOUT a manifest (failed uploads), each object in its own
   * storage. Orphan dumps WITH a manifest are restorable and are kept intact.
   * Storages that could not be listed are not touched. Partial failures are reported.
   */
  async reconcileRun(): Promise<ReconcileResult> {
    const preview = await this.reconcilePreview();
    const errors: CleanupError[] = [];

    const dbRowsDeleted = await this.backupRepository.deleteByIds(
      preview.staleDbRows.map((r) => r.id),
    );

    const deleteObject = async (ref: StoredObjectRef): Promise<boolean> => {
      try {
        const storage = await this.storageResolver.resolve(ref.storageConnectionId);
        await storage.delete(ref.key);
        return true;
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        errors.push({ key: ref.key, message });
        return false;
      }
    };

    let manifestsDeleted = 0;
    for (const manifest of preview.orphanManifests) {
      if (await deleteObject(manifest)) manifestsDeleted += 1;
    }

    let dumpsDeleted = 0;
    let untrackedKept = 0;
    for (const dump of preview.orphanDumps) {
      if (dump.hasManifest) {
        untrackedKept += 1; // restorable — never auto-delete
        continue;
      }
      if (await deleteObject(dump)) dumpsDeleted += 1;
    }

    return {
      dbRowsDeleted,
      manifestsDeleted,
      dumpsDeleted,
      untrackedKept,
      unreachableStorages: preview.unreachableStorages,
      errors,
    };
  }

  // --- Core engine --------------------------------------------------------

  async enqueueRetention(
    connectionSlug: string,
    category: BackupCategory,
    policy: RetentionPolicy,
  ): Promise<{ enqueued: boolean; jobId?: string }> {
    if (this.retentionQueue) {
      const job = await this.retentionQueue.add(
        RETENTION_JOB_NAME,
        { connectionSlug, category, policy },
        { removeOnComplete: true },
      );
      return { enqueued: true, jobId: job.id };
    }
    await this.applyRetention(connectionSlug, category, policy);
    return { enqueued: false };
  }

  private async prune(
    connectionSlug: string,
    category: BackupCategory,
    policy: RetentionPolicy,
  ): Promise<CleanupResult> {
    const { items } = await this.computeDryRun(connectionSlug, category, policy);
    return this.deleteItems(items);
  }

  /**
   * Deletes the dry-run `items` (already filtered for the protected floor and
   * in-use dumps) from storage and the control database, in chunks. `onChunk`
   * receives how many dumps each chunk handled.
   */
  private async deleteItems(
    items: StoredDump[],
    onChunk?: (handled: number) => void,
  ): Promise<CleanupResult> {
    const errors: CleanupError[] = [];
    let deleted = 0;
    let freedBytes = 0;

    for (let i = 0; i < items.length; i += PRUNE_CHUNK_SIZE) {
      const chunk = items.slice(i, i + PRUNE_CHUNK_SIZE);
      const result = await this.deleteChunk(chunk);
      errors.push(...result.errors);
      deleted += result.deletedKeys.length;
      freedBytes += result.freedBytes;
      onChunk?.(chunk.length);
    }

    return { deleted, freedMb: this.bytesToMb(freedBytes), errors };
  }

  private async deleteChunk(
    items: StoredDump[],
  ): Promise<{ deletedKeys: string[]; freedBytes: number; errors: CleanupError[] }> {
    const errors: CleanupError[] = [];
    const successfulKeys: string[] = [];
    let freedBytes = 0;

    // Each dump is deleted from the storage it was listed in.
    const byStorage = new Map<string | null, StoredDump[]>();
    for (const item of items) {
      const id = item.storageConnectionId ?? null;
      const group = byStorage.get(id) ?? [];
      group.push(item);
      byStorage.set(id, group);
    }

    for (const [storageConnectionId, group] of byStorage) {
      let storage: StorageProvider;
      try {
        storage = await this.storageResolver.resolve(storageConnectionId);
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        errors.push(...group.map((item) => ({ key: item.key, message })));
        continue;
      }
      const deleted = await this.deleteFromStorage(storage, group, errors);
      for (const item of deleted) {
        successfulKeys.push(item.key);
        freedBytes += item.size;
      }
    }

    // Stage 2: Purge corresponding records from control database
    if (successfulKeys.length > 0) {
      await this.backupRepository.deleteByFileKeys(successfulKeys);
    }

    return { deletedKeys: successfulKeys, freedBytes, errors };
  }

  /**
   * Stage 1: physical deletion in one storage with DeleteObjects batches. Dumps
   * go first; a manifest is only removed for a dump that is really gone, so a
   * failed dump never loses its manifest. Returns the items whose dump and
   * manifest are both confirmed deleted.
   */
  private async deleteFromStorage(
    storage: StorageProvider,
    items: StoredDump[],
    errors: CleanupError[],
  ): Promise<StoredDump[]> {
    const dumpResult = await storage.deleteMany(items.map((item) => item.key));
    errors.push(...dumpResult.errors);
    const deletedDumps = new Set(dumpResult.deleted);
    const goneItems = items.filter((item) => deletedDumps.has(item.key));

    const manifestKeyOf = (key: string) => key.replace(/\.dump$/, '.manifest.json');
    const manifestResult =
      goneItems.length > 0
        ? await storage.deleteMany(goneItems.map((item) => manifestKeyOf(item.key)))
        : { deleted: [] as string[], errors: [] as CleanupError[] };
    errors.push(...manifestResult.errors);
    const deletedManifests = new Set(manifestResult.deleted);

    // Both remote files must be confirmed deleted before database record purge
    return goneItems.filter((item) => deletedManifests.has(manifestKeyOf(item.key)));
  }

  /**
   * Computes the non-destructive Dry Run simulation for retention evaluation.
   * Reports candidate dumps, exact sizes, protected floor items, and reasons without mutating storage or DB.
   */
  async computeDryRun(
    connectionSlug: string,
    category: BackupCategory,
    policy: RetentionPolicy,
  ): Promise<DryRun> {
    const dumps = await this.backupService.listStoredDumps(connectionSlug, category);
    if (dumps.length === 0) {
      return { candidates: [], items: [], protectedCount: 0, totalBytes: 0 };
    }

    const inUse = await this.getInUseDumps();
    const dbJobs = await this.backupRepository.findByFileKeys(dumps.map((d) => d.key));
    const jobByFileKey = new Map(dbJobs.map((j) => [j.fileKey, j.id]));

    return this.evaluateDryRun(dumps, policy, inUse, jobByFileKey);
  }

  /**
   * Applies a policy to the dumps of one category (newest first). Owns the
   * protected-floor and in-use rules, shared by every caller.
   */
  private evaluateDryRun(
    dumps: StoredDump[],
    policy: RetentionPolicy,
    inUse: InUseDumps,
    jobByFileKey: Map<string | null, string>,
  ): DryRun {
    if (dumps.length === 0) {
      return { candidates: [], items: [], protectedCount: 0, totalBytes: 0 };
    }

    const protectedFloor = Math.max(policy.keepLast ?? 0, 1);
    const cutoff =
      policy.maxAgeDays != null ? Date.now() - policy.maxAgeDays * MS_PER_DAY : null;
    const capBytes =
      policy.maxTotalSizeMb != null ? policy.maxTotalSizeMb * BYTES_PER_MB : null;
    const keepLastOnly = policy.maxAgeDays == null && policy.maxTotalSizeMb == null;

    const candidates: DryRunCandidate[] = [];
    const toDeleteItems: StoredDump[] = [];
    let cumulative = 0;
    let freedBytes = 0;
    let actualProtected = 0;

    dumps.forEach((dump, index) => {
      cumulative += dump.size;
      const jobId = jobByFileKey.get(dump.key) ?? null;

      if (index < protectedFloor) {
        actualProtected++;
        candidates.push({
          fileKey: dump.key,
          sizeBytes: dump.size,
          lastModified: dump.lastModified.toISOString(),
          category: dump.category,
          reason: 'protected_floor',
          jobId,
          isProtected: true,
        });
        return;
      }

      if (
        inUse.anyStorage.has(dump.key) ||
        inUse.exact.has(storageRef(dump.storageConnectionId, dump.key))
      ) {
        actualProtected++;
        candidates.push({
          fileKey: dump.key,
          sizeBytes: dump.size,
          lastModified: dump.lastModified.toISOString(),
          category: dump.category,
          reason: 'protected_active_restore',
          jobId,
          isProtected: true,
        });
        return;
      }

      const tooOld = cutoff != null && dump.lastModified.getTime() < cutoff;
      const overCap = capBytes != null && cumulative > capBytes;

      if (keepLastOnly || tooOld || overCap) {
        let reason = 'exceeds_keep_last';
        if (tooOld) {
          reason = 'exceeds_max_age';
        } else if (overCap) {
          reason = 'exceeds_max_total_size';
        }

        candidates.push({
          fileKey: dump.key,
          sizeBytes: dump.size,
          lastModified: dump.lastModified.toISOString(),
          category: dump.category,
          reason,
          jobId,
          isProtected: false,
        });
        toDeleteItems.push(dump);
        freedBytes += dump.size;
      } else {
        candidates.push({
          fileKey: dump.key,
          sizeBytes: dump.size,
          lastModified: dump.lastModified.toISOString(),
          category: dump.category,
          reason: 'within_retention_window',
          jobId,
          isProtected: true,
        });
      }
    });

    return {
      candidates,
      items: toDeleteItems,
      protectedCount: actualProtected,
      totalBytes: freedBytes,
    };
  }

  /**
   * Resolves which dumps to delete. Preserved for backward-compatibility.
   */
  async selectForDeletion(
    connectionSlug: string,
    category: BackupCategory,
    policy: RetentionPolicy,
  ): Promise<StoredDump[]> {
    const dryRun = await this.computeDryRun(connectionSlug, category, policy);
    return dryRun.items;
  }

  /**
   * Dumps that are the source of a PENDING or RUNNING restore, must never be
   * pruned. A queued restore reads its dump later: deleting it now would make
   * the restore fail after the user confirmed it. A dump is identified by its
   * storage and key; when the storage is unknown the key is protected everywhere.
   */
  private async getInUseDumps(): Promise<InUseDumps> {
    const [pending, running] = await Promise.all([
      this.restoreRepository.findByStatus(JobStatus.PENDING),
      this.restoreRepository.findByStatus(JobStatus.RUNNING),
    ]);
    const inUse: InUseDumps = { exact: new Set(), anyStorage: new Set() };
    const add = (key: string, storageConnectionId: string | null | undefined) => {
      if (storageConnectionId) inUse.exact.add(storageRef(storageConnectionId, key));
      else inUse.anyStorage.add(key);
    };
    for (const job of [...pending, ...running]) {
      if (job.storageKey) {
        add(job.storageKey, job.storageConnectionId);
      } else if (job.sourceBackupId) {
        const backup = await this.backupRepository.findById(job.sourceBackupId);
        if (backup?.fileKey) add(backup.fileKey, backup.storageConnectionId);
      }
    }
    return inUse;
  }

  private toPreview(dryRun: {
    candidates: DryRunCandidate[];
    items: StoredDump[];
    protectedCount: number;
    totalBytes: number;
  }): CleanupPreview {
    return {
      items: dryRun.items,
      count: dryRun.items.length,
      totalSizeMb: this.bytesToMb(dryRun.totalBytes),
      totalBytes: dryRun.totalBytes,
      protectedCount: dryRun.protectedCount,
      candidates: dryRun.candidates,
    };
  }

  private hasCriterion(policy: RetentionPolicy): boolean {
    return (
      policy.keepLast != null ||
      policy.maxAgeDays != null ||
      policy.maxTotalSizeMb != null
    );
  }

  private assertHasCriterion(policy: RetentionPolicy): void {
    if (!this.hasCriterion(policy)) {
      throw new BadRequestException(
        'Debe indicar al menos un criterio: "keepLast", "maxAgeDays" o "maxTotalSizeMb".',
      );
    }
  }

  private bytesToMb(bytes: number): number {
    return Number((bytes / BYTES_PER_MB).toFixed(2));
  }
}
