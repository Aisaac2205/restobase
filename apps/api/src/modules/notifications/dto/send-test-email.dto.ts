import { IsEmail, IsOptional } from 'class-validator';

export class SendTestEmailDto {
  @IsOptional()
  @IsEmail()
  to?: string;
}
