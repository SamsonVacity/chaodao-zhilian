import { IsString, IsOptional, IsUUID, IsObject } from 'class-validator';

export class CreateSnapshotDto {
  @IsUUID()
  novelId: string;

  @IsString()
  @IsOptional()
  snapshotType?: string;

  @IsString()
  @IsOptional()
  summary?: string;

  @IsString()
  @IsOptional()
  contentSnapshot?: string;

  @IsObject()
  @IsOptional()
  bibleSnapshot?: Record<string, any>;

  @IsObject()
  @IsOptional()
  planningSnapshot?: Record<string, any>;

  @IsObject()
  @IsOptional()
  characterStates?: Record<string, any>;

  @IsObject()
  @IsOptional()
  stats?: Record<string, any>;
}
