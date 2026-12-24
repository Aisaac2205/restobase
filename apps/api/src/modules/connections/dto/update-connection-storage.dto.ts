import { IsUUID, ValidateIf } from 'class-validator';

/** Body of `PATCH /connections/:id/storage`. The field is required: null picks the default storage. */
export class UpdateConnectionStorageDto {
  @ValidateIf((dto: UpdateConnectionStorageDto) => dto.storageConnectionId !== null)
  @IsUUID()
  storageConnectionId!: string | null;
}
