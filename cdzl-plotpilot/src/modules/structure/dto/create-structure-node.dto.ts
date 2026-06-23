import { IsString, IsOptional, IsUUID, IsInt, IsNotEmpty, IsIn, Min } from 'class-validator';

export class CreateStructureNodeDto {
  @IsUUID()
  @IsNotEmpty()
  novelId: string;

  @IsUUID()
  @IsOptional()
  parentId?: string;

  @IsString()
  @IsNotEmpty()
  @IsIn(['part', 'volume', 'act', 'chapter'])
  nodeType: string;

  @IsString()
  @IsNotEmpty()
  title: string;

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
