import { IsUUID, IsString, IsOptional, IsArray, IsObject } from 'class-validator';

export class CreateUnifiedSnapshotDto {
  @IsUUID()
  novelId: string;

  @IsString()
  triggerType: string;

  @IsString()
  name: string;

  @IsString()
  @IsOptional()
  description?: string;

  @IsObject()
  @IsOptional()
  storyState?: Record<string, any>;

  @IsObject()
  @IsOptional()
  characterMasks?: Record<string, any>;

  @IsObject()
  @IsOptional()
  emotionLedger?: Record<string, any>;

  @IsArray()
  @IsOptional()
  activeForeshadows?: string[];

  @IsString()
  @IsOptional()
  outline?: string;

  @IsString()
  @IsOptional()
  recentSummary?: string;
}
