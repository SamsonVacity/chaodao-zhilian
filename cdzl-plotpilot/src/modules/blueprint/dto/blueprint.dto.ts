import { IsString, IsNumber, IsOptional, IsArray, IsObject, IsIn } from 'class-validator';

export class UpsertStructureDto {
  @IsString()
  @IsIn(['THREE_ACT', 'FOUR_ACT', 'HERO_JOURNEY', 'WUXIA'])
  structureType: string;

  @IsOptional()
  @IsArray()
  acts?: Record<string, any>[];

  @IsOptional()
  @IsArray()
  majorEvents?: Record<string, any>[];

  @IsOptional()
  @IsArray()
  characterArcs?: Record<string, any>[];
}

export class PlanActDto {
  @IsNumber()
  actNumber: number;

  @IsNumber()
  startChapter: number;

  @IsNumber()
  endChapter: number;

  @IsOptional()
  @IsString()
  structureType?: string;
}

export class PlanChapterDto {
  @IsNumber()
  chapterNumber: number;

  @IsOptional()
  @IsString()
  phase?: string;

  @IsOptional()
  @IsNumber()
  totalChapters?: number;

  @IsOptional()
  @IsObject()
  characterFocus?: Record<string, any>;

  @IsOptional()
  @IsArray()
  foreshadows?: Record<string, any>[];
}

export class EvaluatePlanDto {
  @IsNumber()
  chapterNumber: number;

  @IsString()
  chapterContent: string;

  @IsOptional()
  @IsObject()
  planContent?: Record<string, any>;
}

export class AdjustPlanDto {
  @IsNumber()
  chapterNumber: number;

  @IsString()
  feedback: string;
}
