import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsString, IsOptional, IsIn, IsInt, Min, Max } from 'class-validator';

export class GenerateDto {
  @ApiProperty({ description: '用户提示词', example: '写一段玄幻小说的开头' })
  @IsString()
  prompt: string;

  @ApiPropertyOptional({ description: '系统提示词', example: '你是一位玄幻小说作家' })
  @IsOptional()
  @IsString()
  systemPrompt?: string;

  @ApiPropertyOptional({
    description: '使用的模型',
    example: 'deepseek-v4',
    enum: ['mimo-v2.5-pro', 'deepseek-v4', 'gpt-4o', 'minimax'],
    default: 'deepseek-v4',
  })
  @IsOptional()
  @IsString()
  @IsIn(['mimo-v2.5-pro', 'deepseek-v4', 'gpt-4o', 'minimax'])
  model?: string;

  @ApiPropertyOptional({ description: '最大输出 token 数', example: 2000, default: 2000 })
  @IsOptional()
  @IsInt()
  @Min(100)
  @Max(8000)
  maxTokens?: number;

  @ApiPropertyOptional({ description: '温度（0-1）', example: 0.8, default: 0.8 })
  @IsOptional()
  temperature?: number;
}
