import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { StorageConnectionEntity } from '../../database/entities/storage-connection.entity';
import { StorageType } from '../../database/enums/storage-type.enum';
import { resolveUniqueSlug, slugify } from '../../common/utils/slugify';
import { CreateStorageConnectionDto } from './dto/create-storage-connection.dto';
import { UpdateStorageConnectionDto } from './dto/update-storage-connection.dto';
import { DeleteStorageConnectionDto } from './dto/delete-storage-connection.dto';
import { StorageRepository } from './storage.repository';
import { StorageProbe, StorageProbeTarget } from './storage-probe.service';
import { StorageTestResult } from './interfaces/storage-test-result.interface';

const PG_UNIQUE_VIOLATION = '23505';
const OBJECT_STORAGE_FIELDS = ['endpoint', 'bucket', 'accessKey', 'secretKey'] as const;
const OBJECT_UPDATE_FIELDS = [
  'endpoint',
  'region',
  'bucket',
  'forcePathStyle',
  'accessKey',
  'secretKey',
] as const;

@Injectable()
export class StorageService {
  constructor(
    private readonly repository: StorageRepository,
    private readonly probe: StorageProbe,
  ) {}

  findAll(): Promise<StorageConnectionEntity[]> {
    return this.repository.findAll();
  }

  async findById(id: string): Promise<StorageConnectionEntity> {
    const found = await this.repository.findByIdSafe(id);
    if (!found) {
      throw new NotFoundException(`Conexión de almacenamiento "${id}" no encontrada`);
    }
    return found;
  }

  // Tests a configuration before it is saved. It is validated the same way a
  // create is (so the probe never runs on a half-filled or mistyped config), but
  // nothing is persisted.
  // async so an invalid config throws as a rejected promise, not synchronously
  // (normalize runs before the probe's promise exists).
  async testConfig(dto: CreateStorageConnectionDto): Promise<StorageTestResult> {
    return this.probe.probe(this.normalize(dto) as StorageProbeTarget);
  }

  async testById(id: string): Promise<StorageTestResult> {
    // The full row: the probe needs the decrypted secrets to reach the bucket.
    const connection = await this.repository.findById(id);
    if (!connection) {
      throw new NotFoundException(`Conexión de almacenamiento "${id}" no encontrada`);
    }
    return this.probe.probe(connection);
  }

  async create(dto: CreateStorageConnectionDto): Promise<StorageConnectionEntity> {
    this.assertCanBeDefault(dto.storageType, dto.isDefault);
    const data = this.normalize(dto);
    const slug = await this.generateUniqueSlug(dto.name);
    try {
      return await this.repository.create({ ...data, slug });
    } catch (error) {
      const code =
        (error as { code?: string }).code ??
        (error as { driverError?: { code?: string } }).driverError?.code;
      if (code === PG_UNIQUE_VIOLATION) {
        // Slugs are server-generated unique, so a 23505 is the single-default
        // partial index: a concurrent insert won the race to be the default.
        throw new ConflictException('Ya existe una conexión de almacenamiento predeterminada.');
      }
      throw error;
    }
  }

  async update(id: string, dto: UpdateStorageConnectionDto): Promise<StorageConnectionEntity> {
    const existing = await this.repository.findByIdSafe(id);
    if (!existing) {
      throw new NotFoundException(`Conexión de almacenamiento "${id}" no encontrada`);
    }
    try {
      const result = await this.repository.update(id, this.buildUpdate(existing, dto));
      if (result === 'missing') {
        throw new NotFoundException(`Conexión de almacenamiento "${id}" no encontrada`);
      }
      return result;
    } catch (error) {
      const code =
        (error as { code?: string }).code ??
        (error as { driverError?: { code?: string } }).driverError?.code;
      if (code === PG_UNIQUE_VIOLATION) {
        throw new ConflictException('Ya existe una conexión de almacenamiento predeterminada.');
      }
      throw error;
    }
  }

  async delete(id: string, dto: DeleteStorageConnectionDto): Promise<void> {
    const existing = await this.repository.findByIdSafe(id);
    if (!existing) {
      throw new NotFoundException(`Conexión de almacenamiento "${id}" no encontrada`);
    }
    // Deleting the default is the consequential delete: it leaves the system with
    // no default target. Require the exact name typed back, like the UI does.
    if (existing.isDefault && dto.confirmName !== existing.name) {
      throw new ForbiddenException(
        'Para eliminar la conexión predeterminada, confirme su nombre exacto (confirmName).',
      );
    }
    const result = await this.repository.softDelete(id);
    if (result === 'missing') {
      throw new NotFoundException(`Conexión de almacenamiento "${id}" no encontrada`);
    }
  }

  // The changes to persist. `storageType` and `slug` are immutable (not in the
  // DTO); only the fields that belong to the existing type are read, so a local
  // connection never grows object secrets nor an object one paths.
  private buildUpdate(
    existing: StorageConnectionEntity,
    dto: UpdateStorageConnectionDto,
  ): Partial<StorageConnectionEntity> {
    const changes: Partial<StorageConnectionEntity> = {};
    if (dto.name !== undefined) changes.name = dto.name;
    if (dto.color !== undefined) changes.color = dto.color.toLowerCase();
    if (dto.isDefault !== undefined) {
      this.assertCanBeDefault(existing.storageType, dto.isDefault);
      changes.isDefault = dto.isDefault;
    }
    if (existing.storageType === StorageType.LOCAL) {
      if (dto.localPaths !== undefined) changes.localPaths = this.normalizeLocalPaths(dto.localPaths);
    } else {
      for (const field of OBJECT_UPDATE_FIELDS) {
        if (dto[field] !== undefined) changes[field] = dto[field] as never;
      }
    }
    return changes;
  }

  // New backups go to the default, and the local driver arrives with phase 5:
  // until then a local default would make every backup fail.
  private assertCanBeDefault(storageType: StorageType, isDefault: boolean | undefined): void {
    if (isDefault && storageType === StorageType.LOCAL) {
      throw new BadRequestException(
        'Una conexión local todavía no puede ser la predeterminada: el almacenamiento local aún no está disponible para los respaldos.',
      );
    }
  }

  // Enforces the fields each type needs and nulls the other type's, so a local
  // connection never carries object-storage secrets, nor an object one paths.
  private normalize(dto: CreateStorageConnectionDto): Partial<StorageConnectionEntity> {
    const base = {
      name: dto.name,
      storageType: dto.storageType,
      color: dto.color.toLowerCase(),
      isDefault: dto.isDefault ?? false,
    };

    if (dto.storageType === StorageType.LOCAL) {
      return {
        ...base,
        localPaths: this.normalizeLocalPaths(dto.localPaths),
        endpoint: null,
        region: null,
        bucket: null,
        forcePathStyle: false,
        accessKey: null,
        secretKey: null,
      };
    }

    const missing = OBJECT_STORAGE_FIELDS.filter((field) => !dto[field]);
    if (missing.length > 0) {
      throw new BadRequestException(
        `Faltan campos para almacenamiento de objetos: ${missing.join(', ')}.`,
      );
    }
    return {
      ...base,
      endpoint: dto.endpoint!,
      // R2 ignores the region but the SDK wants one; default it to "auto".
      region: dto.region ?? (dto.storageType === StorageType.R2 ? 'auto' : null),
      bucket: dto.bucket!,
      forcePathStyle: dto.forcePathStyle ?? false,
      accessKey: dto.accessKey!,
      secretKey: dto.secretKey!,
      localPaths: null,
    };
  }

  private normalizeLocalPaths(paths: string[] | undefined): string[] {
    if (!paths || paths.length === 0) {
      throw new BadRequestException('Una conexión local necesita al menos una ruta.');
    }
    const cleaned = paths.map((path) => path.trim());
    for (const path of cleaned) {
      if (path.length === 0 || path.includes('\0') || path.split(/[\\/]/).includes('..')) {
        throw new BadRequestException(`Ruta local inválida: "${path}".`);
      }
      if (!StorageService.isAbsolutePath(path)) {
        throw new BadRequestException(`La ruta local debe ser absoluta: "${path}".`);
      }
    }
    if (new Set(cleaned).size !== cleaned.length) {
      throw new BadRequestException('Las rutas locales no pueden repetirse.');
    }
    return cleaned;
  }

  // Absolute on POSIX ("/data"), Windows ("C:\data") or a UNC share ("\\host\share").
  private static isAbsolutePath(path: string): boolean {
    return path.startsWith('/') || /^[A-Za-z]:[\\/]/.test(path) || path.startsWith('\\\\');
  }

  private async generateUniqueSlug(name: string): Promise<string> {
    const reserved = new Set(await this.repository.findAllSlugs());
    return resolveUniqueSlug(slugify(name, 'storage'), reserved);
  }
}
