import { IsString, IsOptional, IsIn, IsUUID } from 'class-validator';

export class CreateWhitelistEntryDto {
  @IsUUID()
  novelId: string;

  @IsString()
  pattern: string;

  @IsString()
  @IsOptional()
  reason?: string;

  @IsIn(['chapter', 'character', 'scene', 'global'])
  scope: string;

  @IsString()
  @IsOptional()
  scopeValue?: string;
}
