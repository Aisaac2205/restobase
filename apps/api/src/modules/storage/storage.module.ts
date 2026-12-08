import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { StorageConnectionEntity } from '../../database/entities/storage-connection.entity';
import { StorageController } from './storage.controller';
import { StorageRepository } from './storage.repository';
import { StorageService } from './storage.service';
import { StorageProbe } from './storage-probe.service';
import { LegacyStorageSeedService } from './legacy-storage-seed.service';
import { StorageResolver } from './storage-resolver.service';

@Module({
  imports: [TypeOrmModule.forFeature([StorageConnectionEntity])],
  controllers: [StorageController],
  providers: [
    StorageService,
    StorageRepository,
    StorageProbe,
    LegacyStorageSeedService,
    StorageResolver,
  ],
  exports: [StorageService, StorageResolver],
})
export class StorageModule {}
