import { IsOptional, IsString, MaxLength } from 'class-validator';

/**
 * Body of `DELETE /storage/:id`. A non-default connection is deleted without one.
 * Deleting the default connection needs the exact name typed back (only the
 * service knows which connection is the default, so it is optional here and the
 * service refuses a default delete that leaves it out or mistyped).
 */
export class DeleteStorageConnectionDto {
  @IsOptional()
  @IsString()
  @MaxLength(100)
  confirmName?: string;
}
