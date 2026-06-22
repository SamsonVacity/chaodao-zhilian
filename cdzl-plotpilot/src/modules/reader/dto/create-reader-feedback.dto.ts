import { IsUUID, IsInt, IsString, IsOptional, Min, MaxLength } from 'class-validator';

export class CreateReaderFeedbackDto {
  @IsUUID()
  novelId: string;

  @IsInt()
  @Min(1)
  chapterNumber: number;

  @IsString()
  @MaxLength(20000)
  chapterContent: string;

  @IsString()
  @IsOptional()
  chapterSummary?: string;
}
