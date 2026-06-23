import { IsInt, IsOptional, IsString, Min } from 'class-validator';

export class ScoreDriftDto {
  @IsInt()
  @Min(1)
  chapterNumber: number;

  @IsString()
  @IsOptional()
  content?: string;

  @IsString()
  @IsOptional()
  fingerprintId?: string;
}
