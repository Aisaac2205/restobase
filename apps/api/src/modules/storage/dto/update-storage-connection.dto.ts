import { OmitType, PartialType } from '@nestjs/mapped-types';
import { CreateStorageConnectionDto } from './create-storage-connection.dto';

// Every field optional, validated only when present. `storageType` is omitted:
// the kind of a connection is fixed at creation (its slug — the backup key prefix
// — and its stored config are built for that kind). `skipNullProperties: false`
// so a field explicitly set to null is rejected, not silently skipped.
export class UpdateStorageConnectionDto extends PartialType(
  OmitType(CreateStorageConnectionDto, ['storageType'] as const),
  { skipNullProperties: false },
) {}
