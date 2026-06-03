import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsString, IsOptional, IsInt, Min, MaxLength } from 'class-validator';

export class CreateChapterDto {
  @ApiProperty({ description: '章节序号', example: 1 })
  @IsInt()
  @Min(1)
  chapterNumber: number;

  @ApiPropertyOptional({ description: '章节标题', example: '第一章 觉醒' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  title?: string;

  @ApiPropertyOptional({ description: '章节内容', example: '在一个遥远的世界...' })
  @IsOptional()
  @IsString()
  content?: string;
}
