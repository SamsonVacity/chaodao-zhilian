import { IsString, IsOptional, IsInt, IsUUID } from 'class-validator';

export class CreatePromptNodeDto {
  @IsUUID()
  templateId: string;

  @IsString()
  nodeKey: string;

  @IsString()
  name: string;

  @IsOptional()
  @IsString()
  description?: string;

  @IsOptional()
  @IsString()
  category?: string;

  @IsOptional()
  @IsString()
  source?: string;

  @IsOptional()
  @IsString()
  outputFormat?: string;

  @IsOptional()
  @IsString()
  contractModule?: string;

  @IsOptional()
  @IsString()
  contractModel?: string;

  @IsOptional()
  @IsString()
  tags?: string;

  @IsOptional()
  @IsString()
  variables?: string;

  @IsOptional()
  @IsString()
  systemFile?: string;

  @IsOptional()
  @IsInt()
  isBuiltin?: number;

  @IsOptional()
  @IsInt()
  sortOrder?: number;

  @IsOptional()
  @IsUUID()
  activeVersionId?: string;
}
