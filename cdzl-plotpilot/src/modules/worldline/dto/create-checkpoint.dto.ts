import {
  IsString,
  IsOptional,
  IsUUID,
  IsInt,
  IsNotEmpty,
  IsIn,
} from 'class-validator';

export class CreateCheckpointDto {
  @IsUUID() @IsNotEmpty()
  novelId: string;

  @IsString() @IsOptional()
  parentId?: string;

  @IsString() @IsNotEmpty()
  @IsIn(['CHAPTER', 'ACT', 'MILESTONE', 'MANUAL', 'STASH', 'PRE_RESET', 'MERGE', 'AUTO'])
  triggerType: string;

  @IsString() @IsNotEmpty()
  name: string;

  @IsString() @IsOptional()
  description?: string;

  @IsString() @IsOptional()
  chapterPointers?: string;

  @IsInt() @IsOptional()
  anchorChapter?: number;

  @IsString() @IsOptional()
  storyState?: string;

  @IsString() @IsOptional()
  characterMasks?: string;

  @IsString() @IsOptional()
  emotionLedger?: string;

  @IsString() @IsOptional()
  activeForeshadows?: string;

  @IsString() @IsOptional()
  outline?: string;

  @IsString() @IsOptional()
  recentSummary?: string;

  @IsString() @IsOptional()
  bibleState?: string;

  @IsString() @IsOptional()
  foreshadowState?: string;

  @IsString() @IsOptional()
  branchName?: string;
}
