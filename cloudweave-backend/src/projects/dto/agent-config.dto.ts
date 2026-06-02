import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, IsIn } from 'class-validator';

const ALLOWED_MODELS = ['deepseek-v4', 'gpt-4o', 'minimax', 'mimo-v2.5-pro'] as const;

export class AgentModelConfigDto {
  @ApiPropertyOptional({ description: '构思 Agent 使用的模型', example: 'mimo-v2.5-pro', enum: ALLOWED_MODELS })
  @IsOptional()
  @IsString()
  @IsIn(ALLOWED_MODELS, { message: `不允许的模型名，可选: ${ALLOWED_MODELS.join(', ')}` })
  concept?: string;

  @ApiPropertyOptional({ description: '人物 Agent 使用的模型', example: 'mimo-v2.5-pro', enum: ALLOWED_MODELS })
  @IsOptional()
  @IsString()
  @IsIn(ALLOWED_MODELS, { message: `不允许的模型名，可选: ${ALLOWED_MODELS.join(', ')}` })
  character?: string;

  @ApiPropertyOptional({ description: '大纲 Agent 使用的模型', example: 'deepseek-v4', enum: ALLOWED_MODELS })
  @IsOptional()
  @IsString()
  @IsIn(ALLOWED_MODELS, { message: `不允许的模型名，可选: ${ALLOWED_MODELS.join(', ')}` })
  outline?: string;

  @ApiPropertyOptional({ description: '初稿 Agent 使用的模型', example: 'deepseek-v4', enum: ALLOWED_MODELS })
  @IsOptional()
  @IsString()
  @IsIn(ALLOWED_MODELS, { message: `不允许的模型名，可选: ${ALLOWED_MODELS.join(', ')}` })
  draft?: string;

  @ApiPropertyOptional({ description: '修订 Agent 使用的模型', example: 'mimo-v2.5-pro', enum: ALLOWED_MODELS })
  @IsOptional()
  @IsString()
  @IsIn(ALLOWED_MODELS, { message: `不允许的模型名，可选: ${ALLOWED_MODELS.join(', ')}` })
  revise?: string;

  @ApiPropertyOptional({ description: '润色 Agent 使用的模型', example: 'mimo-v2.5-pro', enum: ALLOWED_MODELS })
  @IsOptional()
  @IsString()
  @IsIn(ALLOWED_MODELS, { message: `不允许的模型名，可选: ${ALLOWED_MODELS.join(', ')}` })
  polish?: string;
}

/** 默认 Agent 模型配置（全部 deepseek-v4） */
export const DEFAULT_AGENT_MODEL_CONFIG: Record<string, string> = {
  concept: 'deepseek-v4',
  character: 'deepseek-v4',
  outline: 'deepseek-v4',
  draft: 'deepseek-v4',
  revise: 'deepseek-v4',
  polish: 'deepseek-v4',
};

export { ALLOWED_MODELS };
