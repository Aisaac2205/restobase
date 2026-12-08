import {
  IsUUID,
  IsBoolean,
  IsNotEmpty,
  IsOptional,
  IsString,
  ValidateIf,
} from 'class-validator';

// The source of a restore is either a completed backup (`sourceBackupId`) or a
// dump key in a storage connection (`storageKey`). One of them is required: each field is
// validated only while the other one is missing, so a request that names
// neither is rejected. Do not add @IsOptional() to either field, it would skip
// the validation exactly in that case. When both are given, `storageKey` wins.
export class CreateRestoreDto {
  @IsUUID()
  @ValidateIf((o) => !o.storageKey)
  sourceBackupId?: string;

  @IsUUID()
  targetConnectionId!: string;

  @IsBoolean()
  isDryRun!: boolean;

  @IsString()
  @IsNotEmpty()
  @ValidateIf((o) => !o.sourceBackupId)
  storageKey?: string;

  // The storage connection `storageKey` was listed in. Without it the key is read
  // through the R2_* configuration. Ignored for `sourceBackupId`: a backup
  // carries its own storage connection.
  @IsOptional()
  @IsUUID()
  storageConnectionId?: string;
}
