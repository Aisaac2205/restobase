import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { StorageConnectionEntity } from '../../database/entities/storage-connection.entity';
import { StorageController } from './storage.controller';
import { StorageRepository } from './storage.repository';
import { StorageService } from './storage.service';
import { StorageProbe } from './storage-probe.service';

@Module({
  imports: [TypeOrmModule.forFeature([StorageConnectionEntity])],
  controllers: [StorageController],
  providers: [StorageService, StorageRepository, StorageProbe],
  exports: [StorageService],
})
export class StorageModule {}
