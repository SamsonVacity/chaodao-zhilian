import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsInt, IsString, Min, Max, IsIn } from 'class-validator';

export class GenerateChapterDto {
  @ApiPropertyOptional({ description: '目标字数', example: 3000, default: 3000 })
  @IsOptional()
  @IsInt()
  @Min(500)
  @Max(10000)
  targetWords?: number;

  @ApiPropertyOptional({ description: '使用的模型', example: 'deepseek-v4', default: 'deepseek-v4' })
  @IsOptional()
  @IsString()
  @IsIn(['deepseek-v4', 'gpt-4o', 'minimax'])
  model?: string;
}
