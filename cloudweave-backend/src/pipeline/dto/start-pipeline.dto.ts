import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, IsInt, IsIn, Min, Max } from 'class-validator';

export class StartPipelineDto {
  @ApiPropertyOptional({ description: '目标章节数', example: 80, default: 80 })
  @IsOptional()
  @IsInt()
  @Min(5)
  @Max(500)
  chapters?: number;

  @ApiPropertyOptional({ description: '每章目标字数', example: 3000, default: 3000 })
  @IsOptional()
  @IsInt()
  @Min(500)
  @Max(10000)
  wordsPerChapter?: number;

  @ApiPropertyOptional({ description: 'AI 模型', example: 'deepseek-v4', default: 'deepseek-v4' })
  @IsOptional()
  @IsString()
  @IsIn(['deepseek-v4', 'gpt-4o', 'minimax'])
  model?: string;

  @ApiPropertyOptional({ description: '从指定阶段开始（默认从头）', example: 'stage-1' })
  @IsOptional()
  @IsString()
  @IsIn(['stage-1', 'stage-2', 'stage-3', 'stage-4', 'stage-5', 'stage-6', 'stage-7'])
  startFrom?: string;
}
