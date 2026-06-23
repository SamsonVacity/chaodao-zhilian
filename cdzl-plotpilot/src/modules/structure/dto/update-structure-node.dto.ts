import { IsString, IsOptional, IsUUID, IsInt, IsIn, Min } from 'class-validator';

export class UpdateStructureNodeDto {
  @IsUUID()
  @IsOptional()
  parentId?: string;

  @IsString()
  @IsOptional()
  @IsIn(['part', 'volume', 'act', 'chapter'])
  nodeType?: string;

  @IsString()
  @IsOptional()
  title?: string;

  @IsString()
  @IsOptional()
  description?: string;

  @IsInt()
  @Min(0)
  @IsOptional()
  sortOrder?: number;

  @IsInt()
  @Min(1)
  @IsOptional()
  chapterNumber?: number;

  @IsString()
  @IsOptional()
  @IsIn(['planned', 'drafting', 'completed'])
  status?: string;
}
