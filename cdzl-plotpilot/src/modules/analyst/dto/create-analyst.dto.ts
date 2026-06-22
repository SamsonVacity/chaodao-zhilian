import { IsUUID, IsString, IsOptional, IsInt, IsBoolean, IsArray, Min, MaxLength } from 'class-validator';

// ============ Foreshadow Ledger ============

export class CreateSubtextEntryDto {
  @IsUUID()
  novelId: string;

  @IsInt()
  @Min(1)
  chapter: number;

  @IsUUID()
  @IsOptional()
  characterId?: string;

  @IsString()
  @MaxLength(4000)
  question: string;
}

export class UpdateSubtextEntryDto {
  @IsInt()
  @Min(1)
  @IsOptional()
  chapter?: number;

  @IsUUID()
  @IsOptional()
  characterId?: string;

  @IsString()
  @MaxLength(4000)
  @IsOptional()
  question?: string;

  @IsString()
  @IsOptional()
  status?: string;

  @IsInt()
  @Min(1)
  @IsOptional()
  consumedAtChapter?: number;

  @IsBoolean()
  @IsOptional()
  isPriorityForChapter?: boolean;
}

// ============ Voice Analysis ============

export class CreateVoiceSampleDto {
  @IsUUID()
  novelId: string;

  @IsString()
  aiOriginal: string;

  @IsString()
  authorRefined: string;

  @IsInt()
  @Min(1)
  chapterNumber: number;

  @IsString()
  @IsOptional()
  sceneType?: string;
}

export class ScoreChapterStyleDto {
  @IsUUID()
  novelId: string;

  @IsInt()
  @Min(1)
  chapterNumber: number;

  @IsString()
  content: string;

  @IsString()
  @IsOptional()
  povCharacterId?: string;
}

// ============ Narrative State ============

export class GetEntityStateQueryDto {
  @IsInt()
  @Min(1)
  chapter: number;
}
