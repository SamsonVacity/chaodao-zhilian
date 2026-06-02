import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString } from 'class-validator';

export class AgentModelConfigDto {
  @ApiPropertyOptional({ description: '构思 Agent 使用的模型', example: 'mimo-v2.5-pro' })
  @IsOptional()
  @IsString()
  concept?: string;

  @ApiPropertyOptional({ description: '人物 Agent 使用的模型', example: 'mimo-v2.5-pro' })
  @IsOptional()
  @IsString()
  character?: string;

  @ApiPropertyOptional({ description: '大纲 Agent 使用的模型', example: 'deepseek-v4-flash' })
  @IsOptional()
  @IsString()
  outline?: string;

  @ApiPropertyOptional({ description: '初稿 Agent 使用的模型', example: 'deepseek-v4-flash' })
  @IsOptional()
  @IsString()
  draft?: string;

  @ApiPropertyOptional({ description: '修订 Agent 使用的模型', example: 'mimo-v2.5-pro' })
  @IsOptional()
  @IsString()
  revise?: string;

  @ApiPropertyOptional({ description: '润色 Agent 使用的模型', example: 'mimo-v2.5-pro' })
  @IsOptional()
  @IsString()
  polish?: string;
}

/** 默认 Agent 模型配置（全部 deepseek-v4-flash） */
export const DEFAULT_AGENT_MODEL_CONFIG: Record<string, string> = {
  concept: 'deepseek-v4-flash',
  character: 'deepseek-v4-flash',
  outline: 'deepseek-v4-flash',
  draft: 'deepseek-v4-flash',
  revise: 'deepseek-v4-flash',
  polish: 'deepseek-v4-flash',
};
