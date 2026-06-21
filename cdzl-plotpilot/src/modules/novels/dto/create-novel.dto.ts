import { IsString, IsOptional, IsInt, IsNumber, MaxLength, IsNotEmpty } from 'class-validator';

export class CreateNovelDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(500)
  title: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  slug: string;

  @IsString()
  @IsOptional()
  @MaxLength(200)
  author?: string;

  @IsInt()
  @IsOptional()
  targetChapters?: number;

  @IsString()
  @IsOptional()
  premise?: string;

  @IsString()
  @IsOptional()
  @MaxLength(50)
  autopilotStatus?: string;

  @IsInt()
  @IsOptional()
  autoApproveMode?: number;

  @IsString()
  @IsOptional()
  @MaxLength(50)
  currentStage?: string;

  @IsInt()
  @IsOptional()
  currentAct?: number;

  @IsInt()
  @IsOptional()
  currentChapterInAct?: number;

  @IsInt()
  @IsOptional()
  maxAutoChapters?: number;

  @IsInt()
  @IsOptional()
  lastChapterTension?: number;

  @IsInt()
  @IsOptional()
  beatsCompleted?: number;

  @IsInt()
  @IsOptional()
  currentBeatIndex?: number;
}
