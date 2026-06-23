import { IsString, IsOptional, IsInt, Min, IsIn } from 'class-validator';

export class UpdateConfluenceDto {
  @IsString()
  @IsOptional()
  title?: string;

  @IsString()
  @IsOptional()
  description?: string;

  @IsString()
  @IsOptional()
  storylineIds?: string;

  @IsInt()
  @Min(1)
  @IsOptional()
  targetChapter?: number;

  @IsInt()
  @Min(1)
  @IsOptional()
  actualChapter?: number;

  @IsString()
  @IsOptional()
  @IsIn(['planned', 'approaching', 'resolved', 'cancelled'])
  status?: string;

  @IsString()
  @IsOptional()
  resolutionNotes?: string;
}
