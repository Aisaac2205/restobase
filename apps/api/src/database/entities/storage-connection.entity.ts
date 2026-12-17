import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
  type ValueTransformer,
} from 'typeorm';
import { Exclude } from 'class-transformer';
import { decrypt, encrypt } from '../../common/utils/encryption';
import { StorageType } from '../enums/storage-type.enum';

/**
 * Encrypts a nullable secret column at rest. Unlike the connections' password
 * (always present), storage secrets are null for `local` connections, so the
 * transformer must pass null/undefined through untouched instead of handing it
 * to `encrypt`/`decrypt`.
 */
export const encryptedNullable: ValueTransformer = {
  to: (value: string | null): string | null => (value == null ? value : encrypt(value)),
  from: (value: string | null): string | null => (value == null ? value : decrypt(value)),
};

@Entity('storage_connections')
export class StorageConnectionEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column()
  name!: string;

  @Index('IDX_storage_connections_slug_unique', { unique: true })
  @Column({ type: 'varchar', length: 120 })
  slug!: string;

  @Column({ type: 'enum', enum: StorageType })
  storageType!: StorageType;

  /** Hex color (`#RRGGBB`) the UI uses to tell storage connections apart. */
  @Column({ type: 'varchar', length: 7 })
  color!: string;

  /** At most one connection may be the default; enforced by a partial unique index. */
  @Column({ default: false })
  isDefault!: boolean;

  /** Soft-delete flag; a retired connection keeps its slug so dumps never go orphan. */
  @Column({ default: true })
  isActive!: boolean;

  // --- Object storage (R2 / S3), null for `local` ---

  @Column({ type: 'varchar', nullable: true })
  endpoint!: string | null;

  @Column({ type: 'varchar', nullable: true })
  region!: string | null;

  @Column({ type: 'varchar', nullable: true })
  bucket!: string | null;

  @Column({ default: false })
  forcePathStyle!: boolean;

  @Column({ type: 'varchar', nullable: true, transformer: encryptedNullable })
  @Exclude()
  accessKey!: string | null;

  @Column({ type: 'varchar', nullable: true, transformer: encryptedNullable })
  @Exclude()
  secretKey!: string | null;

  // --- Local (On-Premise), null for object storage ---

  /** 1–3 absolute destination paths for a `local` connection (HA replicas). */
  @Column({ type: 'jsonb', nullable: true })
  localPaths!: string[] | null;

  @CreateDateColumn()
  createdAt!: Date;

  @UpdateDateColumn()
  updatedAt!: Date;
}
