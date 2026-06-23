import { IsInt, IsOptional, IsString, Min } from 'class-validator';

export class ResolveConfluenceDto {
  @IsInt()
  @Min(1)
  actualChapter: number;

  @IsString()
  @IsOptional()
  resolutionNotes?: string;
}
