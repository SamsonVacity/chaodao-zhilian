import { IsString, IsInt, IsOptional, MaxLength, Min, IsNotEmpty } from 'class-validator';

export class EnsureChapterDto {
  @IsString()
  @IsOptional()
  @MaxLength(500)
  title?: string;

  @IsInt()
  @IsOptional()
  @Min(1)
  number?: number;

  @IsString()
  @IsOptional()
  content?: string;
}
