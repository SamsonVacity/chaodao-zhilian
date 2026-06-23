import { IsString, IsInt, Min } from 'class-validator';

export class ScanRequestDto {
  @IsString()
  content: string;

  @IsInt()
  @Min(1)
  chapterNumber: number;
}
