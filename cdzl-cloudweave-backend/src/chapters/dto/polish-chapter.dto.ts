import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, IsIn } from 'class-validator';

export class PolishChapterDto {
  @ApiPropertyOptional({ description: '额外润色指令', example: '增加战斗场面的细节描写' })
  @IsOptional()
  @IsString()
  instruction?: string;

  @ApiPropertyOptional({ description: '使用的模型', example: 'mimo-v2.5-pro', default: 'mimo-v2.5-pro' })
  @IsOptional()
  @IsString()
  @IsIn(['mimo-v2.5-pro', 'deepseek-v4', 'gpt-4o', 'minimax'])
  model?: string;
}
