import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, IsInt, IsIn, Min, Max, ValidateNested } from 'class-validator';
import { Type } from 'class-transformer';

class AgentModelsDto {
  [key: string]: string | undefined;

  @ApiPropertyOptional({ description: '构思 Agent 使用的模型', example: 'mimo-v2.5-pro' })
  @IsOptional()
  @IsString()
  concept?: string;

  @ApiPropertyOptional({ description: '人物 Agent 使用的模型', example: 'mimo-v2.5-pro' })
  @IsOptional()
  @IsString()
  character?: string;

  @ApiPropertyOptional({ description: '大纲 Agent 使用的模型', example: 'deepseek-v4' })
  @IsOptional()
  @IsString()
  outline?: string;

  @ApiPropertyOptional({ description: '初稿 Agent 使用的模型', example: 'deepseek-v4' })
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

  @ApiPropertyOptional({ description: '默认 AI 模型（未指定 agentModels 时统一使用）', example: 'deepseek-v4', default: 'deepseek-v4' })
  @IsOptional()
  @IsString()
  @IsIn(['deepseek-v4', 'gpt-4o', 'minimax', 'mimo-v2.5-pro'])
  model?: string;

  @ApiPropertyOptional({ description: '从指定阶段开始（默认从头）', example: 'stage-1' })
  @IsOptional()
  @IsString()
  @IsIn(['stage-1', 'stage-2', 'stage-3', 'stage-4', 'stage-5', 'stage-6', 'stage-7'])
  startFrom?: string;

  @ApiPropertyOptional({ description: '按 Agent 类型指定模型（未指定的 fallback 到 model）', type: AgentModelsDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => AgentModelsDto)
  agentModels?: AgentModelsDto;
}
