import { IsString, IsOptional, IsUUID, IsNotEmpty, IsInt, IsIn } from 'class-validator';

const ELEMENT_TYPES = ['prop', 'character', 'location', 'foreshadow', 'conflict'] as const;
const STATUSES = ['active', 'resolved', 'pending'] as const;

export class CreateChapterElementDto {
  @IsUUID() @IsNotEmpty()
  novelId: string;

  @IsInt() @IsNotEmpty()
  chapterNumber: number;

  @IsString() @IsNotEmpty()
  @IsIn(ELEMENT_TYPES)
  elementType: string;

  @IsUUID() @IsNotEmpty()
  elementId: string;

  @IsString() @IsNotEmpty()
  elementName: string;

  @IsString() @IsOptional()
  description?: string;

  @IsString() @IsOptional()
  @IsIn(STATUSES)
  status?: string;
}
