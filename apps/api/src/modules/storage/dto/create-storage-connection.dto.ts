import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
} from 'class-validator';
import { StorageType } from '../../../database/enums/storage-type.enum';

/** `#RRGGBB`; the UI stores the colour it tells connections apart by. */
const HEX_COLOR = /^#[0-9a-fA-F]{6}$/;

// Format is checked here; which fields a given `storageType` actually requires
// (credentials for object storage, paths for local) is enforced in the service,
// because class-validator cannot make a field required on another field's value.
export class CreateStorageConnectionDto {
  @IsString() @IsNotEmpty() @MaxLength(100)
  name!: string;

  @IsEnum(StorageType)
  storageType!: StorageType;

  @Matches(HEX_COLOR, { message: 'color must be a #RRGGBB hex string' })
  color!: string;

  @IsOptional() @IsBoolean()
  isDefault?: boolean;

  // --- Object storage (r2 / s3); required for those types, ignored for local ---

  @IsOptional() @IsString() @IsNotEmpty()
  endpoint?: string;

  @IsOptional() @IsString() @IsNotEmpty()
  region?: string;

  @IsOptional() @IsString() @IsNotEmpty()
  bucket?: string;

  @IsOptional() @IsBoolean()
  forcePathStyle?: boolean;

  @IsOptional() @IsString() @IsNotEmpty()
  accessKey?: string;

  @IsOptional() @IsString() @IsNotEmpty()
  secretKey?: string;

  // --- Local (On-Premise); 1–3 absolute paths, required for local only ---

  @IsOptional() @IsArray() @ArrayMinSize(1) @ArrayMaxSize(3) @IsString({ each: true })
  localPaths?: string[];
}
