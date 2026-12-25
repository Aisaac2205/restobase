import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { Environment } from '../enums/environment.enum';
import { DbTypeEnum } from '../enums/db-type.enum';
import { JobStatus } from '../enums/job-status.enum';
import { BackupCategory } from '../enums/backup-category.enum';

export const STORAGE_KEY_VERSION = {
  LEGACY: 1,
  NEW: 2,
} as const;
export type StorageKeyVersion =
  (typeof STORAGE_KEY_VERSION)[keyof typeof STORAGE_KEY_VERSION];

/** One copy of a dump on a storage that keeps several (a local path). */
export interface StorageReplica {
  /** Position of the path in the storage connection's list. */
  index: number;
  path: string;
  success: boolean;
  error?: string;
}

@Entity('backup_jobs')
export class BackupJobEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column()
  connectionId!: string;

  @Column({ type: 'enum', enum: Environment })
  environment!: Environment;

  @Column({ type: 'enum', enum: DbTypeEnum, nullable: true })
  dbType!: DbTypeEnum | null;

  @Column({ type: 'enum', enum: JobStatus, default: JobStatus.PENDING })
  status!: JobStatus;

  @Column({ type: 'varchar', nullable: true })
  fileKey!: string | null;

  @Column({ type: 'integer', default: STORAGE_KEY_VERSION.LEGACY })
  storageKeyVersion!: StorageKeyVersion;

  /**
   * The storage connection this job's dump was written to; fixed once set and
   * never re-pointed at whichever connection is the default later. Null only for
   * an old job that never produced a dump: `CHK_backup_jobs_completed_storage`
   * keeps a completed one from losing track of where its file is.
   */
  @Column({ type: 'uuid', nullable: true })
  storageConnectionId!: string | null;

  /**
   * Where the dump landed, one entry per copy, for a storage that keeps several
   * (Local, 1–3 paths). Null for single-copy storages (R2, S3) and older jobs.
   */
  @Column({ type: 'jsonb', nullable: true })
  storageReplicas!: StorageReplica[] | null;

  @Column({ type: 'enum', enum: BackupCategory, nullable: true })
  category!: BackupCategory | null;

  @Column({ type: 'float', nullable: true })
  fileSizeMb!: number | null;

  @Column({ type: 'varchar', length: 64, nullable: true })
  sha256!: string | null;

  @Column({
    type: 'bigint',
    nullable: true,
    transformer: {
      to: (value: number | null): string | null =>
        value !== null && value !== undefined ? String(value) : null,
      from: (value: string | null): number | null =>
        value !== null && value !== undefined ? Number(value) : null,
    },
  })
  bytes!: number | null;


  @Column({ type: 'timestamp', nullable: true })
  startedAt!: Date | null;

  @Column({ type: 'timestamp', nullable: true })
  completedAt!: Date | null;

  @Column({ type: 'text', nullable: true })
  errorMessage!: string | null;

  @Column()
  triggeredBy!: string;

  @CreateDateColumn()
  createdAt!: Date;
}
