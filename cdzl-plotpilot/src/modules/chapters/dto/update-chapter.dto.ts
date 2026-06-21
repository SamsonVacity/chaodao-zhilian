import { IsString, IsInt, IsOptional, IsNumber, MaxLength, Min, Max } from 'class-validator';

export class UpdateChapterDto {
  @IsInt()
  @IsOptional()
  number?: number;

  @IsString()
  @IsOptional()
  @MaxLength(500)
  title?: string;

  @IsString()
  @IsOptional()
  content?: string;

  @IsString()
  @IsOptional()
  outline?: string;

  @IsString()
  @IsOptional()
  @MaxLength(50)
  status?: string;

  @IsNumber()
  @IsOptional()
  @Min(0)
  @Max(10)
  tensionScore?: number;
}
