import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { StorageConnectionEntity } from '../../database/entities/storage-connection.entity';
import { StorageType } from '../../database/enums/storage-type.enum';
import { resolveUniqueSlug, slugify } from '../../common/utils/slugify';
import { CreateStorageConnectionDto } from './dto/create-storage-connection.dto';
import { StorageRepository } from './storage.repository';
import { StorageProbe, StorageProbeTarget } from './storage-probe.service';
import { StorageTestResult } from './interfaces/storage-test-result.interface';

const PG_UNIQUE_VIOLATION = '23505';
const OBJECT_STORAGE_FIELDS = ['endpoint', 'bucket', 'accessKey', 'secretKey'] as const;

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
