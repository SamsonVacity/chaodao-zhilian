import { IsString, IsOptional, IsIn } from 'class-validator';

const ELEMENT_TYPES = ['prop', 'character', 'location', 'foreshadow', 'conflict'] as const;
const STATUSES = ['active', 'resolved', 'pending'] as const;

export class UpdateChapterElementDto {
  @IsString() @IsOptional()
  @IsIn(ELEMENT_TYPES)
  elementType?: string;

  @IsString() @IsOptional()
  elementName?: string;

  @IsString() @IsOptional()
  description?: string;

  @IsString() @IsOptional()
  @IsIn(STATUSES)
  status?: string;
}
