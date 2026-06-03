import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsString, IsOptional, IsInt, Min, MaxLength } from 'class-validator';

export class UpdateChapterDto {
  @ApiPropertyOptional({ description: '章节序号' })
  @IsOptional()
  @IsInt()
  @Min(1)
  chapterNumber?: number;

  @ApiPropertyOptional({ description: '章节标题' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  title?: string;

  @ApiPropertyOptional({ description: '章节内容' })
  @IsOptional()
  @IsString()
  content?: string;

  @ApiPropertyOptional({ description: '状态', enum: ['draft','ai_generated','revised','polished','final'] })
  @IsOptional()
  @IsString()
  status?: string;
}
