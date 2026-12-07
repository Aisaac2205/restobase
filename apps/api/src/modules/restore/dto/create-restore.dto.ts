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
        const hasR2Key = dto?.r2Key !== undefined && dto.r2Key !== '';
        return hasBackupId !== hasR2Key;
      },
      defaultMessage: () =>
        'Debe especificar exactamente uno de "sourceBackupId" o "r2Key", pero no ambos.',
    },
  });

// The source of a restore is strictly XOR: either a completed backup
// (`sourceBackupId`) or an object-storage dump key (`r2Key`), never neither
// and never both. Each field is still validated whenever present so sending
// both cannot disable the other field's validators.
export class CreateRestoreDto {
  @IsUUID()
  @ValidateIf((o: CreateRestoreDto) => o.sourceBackupId !== undefined || o.r2Key === undefined)
  @ExclusiveRestoreSource()
  sourceBackupId?: string;

  @IsUUID()
  targetConnectionId!: string;

  @IsBoolean()
  isDryRun!: boolean;

  @IsString()
  @IsNotEmpty()
  @ValidateIf((o: CreateRestoreDto) => o.r2Key !== undefined || o.sourceBackupId === undefined)
  @ExclusiveRestoreSource()
  r2Key?: string;
}
