import { IsString, IsOptional, IsArray, IsInt, IsUUID, MaxLength } from 'class-validator';

export class CreateCheckpointDto {
  @IsUUID()
  novelId: string;

  @IsString()
  @MaxLength(255)
  name: string;

  @IsString()
  @IsOptional()
  description?: string;

  @IsInt()
  @IsOptional()
  chapterIndex?: number;

  @IsInt()
  @IsOptional()
  wordCount?: number;

  @IsArray()
  @IsOptional()
  tags?: string[];
}
