import { IsString, IsOptional, IsUUID, IsInt, Min, IsNotEmpty, IsIn } from 'class-validator';

export class CreateConfluenceDto {
  @IsUUID()
  @IsNotEmpty()
  novelId: string;

  @IsString()
  @IsNotEmpty()
  title: string;

  @IsString()
  @IsOptional()
  description?: string;

  @IsString()
  @IsNotEmpty()
  storylineIds: string;

  @IsInt()
  @Min(1)
  @IsOptional()
  targetChapter?: number;

  @IsString()
  @IsOptional()
  @IsIn(['planned', 'approaching', 'resolved', 'cancelled'])
  status?: string;
}
