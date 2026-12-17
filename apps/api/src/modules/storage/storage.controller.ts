import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Req,
} from '@nestjs/common';
import { Request } from 'express';
import { RequirePermission } from '../../common/authorization';
import { setAuditContext } from '../../common/audit/audit-context';
import { CreateStorageConnectionDto } from './dto/create-storage-connection.dto';
import { UpdateStorageConnectionDto } from './dto/update-storage-connection.dto';
import { DeleteStorageConnectionDto } from './dto/delete-storage-connection.dto';
import { StorageService } from './storage.service';

@Controller('storage')
@RequirePermission('storage')
export class StorageController {
  constructor(private readonly service: StorageService) {}

  @Get()
  findAll() {
    return this.service.findAll();
  }

  @Get(':id')
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.service.findById(id);
  }

  @Post()
  async create(@Body() dto: CreateStorageConnectionDto, @Req() req: Request) {
    const result = await this.service.create(dto);
    setAuditContext(req, { resourceId: result.id });
    return result;
  }

  @Post('test-raw')
  testRaw(@Body() dto: CreateStorageConnectionDto, @Req() req: Request) {
    setAuditContext(req, { resourceId: dto.storageType });
    return this.service.testConfig(dto);
  }

  @Post(':id/test')
  async testById(@Param('id', ParseUUIDPipe) id: string, @Req() req: Request) {
    setAuditContext(req, { resourceId: id });
    return this.service.testById(id);
  }

  @Patch(':id')
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateStorageConnectionDto,
    @Req() req: Request,
  ) {
    setAuditContext(req, { resourceId: id });
    return this.service.update(id, dto);
  }

  @Delete(':id')
  async remove(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: DeleteStorageConnectionDto,
    @Req() req: Request,
  ) {
    setAuditContext(req, { resourceId: id });
    return this.service.delete(id, dto);
  }
}
