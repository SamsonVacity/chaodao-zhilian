import { IsString, IsOptional, IsUUID, IsInt, IsNotEmpty } from 'class-validator';

export class CreateChapterSummaryDto {
  @IsUUID() @IsNotEmpty() novelId: string;
  @IsUUID() @IsNotEmpty() chapterId: string;
  @IsString() @IsNotEmpty() chapterTitle: string;
  @IsInt() @IsNotEmpty() chapterNumber: number;
  @IsString() @IsOptional() summary?: string;
  @IsString() @IsOptional() keyEvents?: string;
  @IsString() @IsOptional() characterAppearances?: string;
}

export class UpdateChapterSummaryDto {
  @IsString() @IsOptional() chapterTitle?: string;
  @IsInt() @IsOptional() chapterNumber?: number;
  @IsString() @IsOptional() summary?: string;
  @IsString() @IsOptional() keyEvents?: string;
  @IsString() @IsOptional() characterAppearances?: string;
}
