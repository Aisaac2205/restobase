import {
  IsString,
  IsUUID,
  IsNotEmpty,
  MaxLength,
  IsEnum,
  IsInt,
  Min,
  Max,
  IsOptional,
  ValidateBy,
} from 'class-validator';
import { Environment } from '../../../database/enums/environment.enum';
import { DbTypeEnum } from '../../../database/enums/db-type.enum';
import {
  isSafeCliArgument,
  isSafeDatabaseName,
  isSafeHost,
} from '../../backup/strategies/cli-subprocess';

export const SafeCliArg = () =>
  ValidateBy({
    name: 'isSafeCliArgument',
    validator: {
      validate: (value: unknown) => isSafeCliArgument(value),
      defaultMessage: (args) =>
        `${args?.property ?? 'value'} must not start with "-" or contain control characters`,
    },
  });

export const SafeHost = () =>
  ValidateBy({
    name: 'isSafeHost',
    validator: {
      validate: (value: unknown) => isSafeHost(value),
      defaultMessage: () =>
        'host must not start with "-", contain control characters, or include "/" or "\\"',
    },
  });

export const SafeDatabaseName = () =>
  ValidateBy({
    name: 'isSafeDatabaseName',
    validator: {
      validate: (value: unknown) => isSafeDatabaseName(value),
      defaultMessage: () =>
        'database must not start with "-", contain control characters or "=", or use a postgres(ql):// URI',
    },
  });

export class CreateConnectionDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  name!: string;

  @IsEnum(Environment)
  environment!: Environment;

  // Left unset when omitted: the column default of ConnectionEntity (postgres)
  // applies. Do not give it an initializer here, because PartialType copies
  // initializers to UpdateConnectionDto and every update would then reset the
  // engine to postgres.
  @IsOptional()
  @IsEnum(DbTypeEnum)
  dbType?: DbTypeEnum;

  @IsString()
  @IsNotEmpty()
  @SafeHost()
  host!: string;

  @IsInt()
  @Min(1)
  @Max(65535)
  port!: number;

  @IsString()
  @IsNotEmpty()
  @SafeDatabaseName()
  database!: string;

  @IsString()
  @IsNotEmpty()
  @SafeCliArg()
  username!: string;

  @IsString()
  @IsNotEmpty()
  password!: string;

  /** Where the dumps go (PROD only, the only one backed up). Left out: the default storage. */
  @IsOptional()
  @IsUUID()
  storageConnectionId?: string;
}
