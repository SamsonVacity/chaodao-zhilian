import {
  IsString,
  IsOptional,
  IsInt,
  IsObject,
  Min,
} from 'class-validator';

export class UpdateChapterBudgetDto {
  @IsInt()
  @IsOptional()
  @Min(100)
  targetWordCount?: number;

  @IsInt()
  @IsOptional()
  @Min(100)
  minWordCount?: number;

  @IsInt()
  @IsOptional()
  @Min(100)
  maxWordCount?: number;

  @IsString()
  @IsOptional()
  pacingTarget?: string;

  @IsObject()
  @IsOptional()
  beatAllocation?: any;

  @IsObject()
  @IsOptional()
  styleGuidelines?: any;
}
