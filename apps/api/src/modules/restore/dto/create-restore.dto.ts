import {
  IsUUID,
  IsBoolean,
  IsNotEmpty,
  IsString,
  ValidateBy,
  ValidateIf,
} from 'class-validator';

const ExclusiveRestoreSource = () =>
  ValidateBy({
    name: 'exclusiveRestoreSource',
    validator: {
      validate: (_value: unknown, args) => {
        const dto = args?.object as Partial<CreateRestoreDto> | undefined;
        const hasBackupId = dto?.sourceBackupId !== undefined && dto.sourceBackupId !== '';
        const hasStorageKey = dto?.storageKey !== undefined && dto.storageKey !== '';
        return hasBackupId !== hasStorageKey;
      },
      defaultMessage: () =>
        'Debe especificar exactamente uno de "sourceBackupId" o "storageKey", pero no ambos.',
    },
  });

// The source of a restore is strictly XOR: either a completed backup
// (`sourceBackupId`) or a dump key in a storage connection (`storageKey`), never neither
// and never both. Each field is still validated whenever present so sending
// both cannot disable the other field's validators.
export class CreateRestoreDto {
  @IsUUID()
  @ValidateIf((o: CreateRestoreDto) => o.sourceBackupId !== undefined || o.storageKey === undefined)
  @ExclusiveRestoreSource()
  sourceBackupId?: string;

  @IsUUID()
  targetConnectionId!: string;

  @IsBoolean()
  isDryRun!: boolean;

  @IsString()
  @IsNotEmpty()
  @ValidateIf((o: CreateRestoreDto) => o.storageKey !== undefined || o.sourceBackupId === undefined)
  @ExclusiveRestoreSource()
  storageKey?: string;

  // The storage connection `storageKey` was listed in, required with it: a key
  // alone does not say which bucket or disk it is in. Ignored for
  // `sourceBackupId`: a backup carries its own storage connection.
  @IsUUID()
  @ValidateIf((o: CreateRestoreDto) => o.storageKey !== undefined || o.storageConnectionId != null)
  storageConnectionId?: string;
}
