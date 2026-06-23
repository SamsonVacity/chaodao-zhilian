import { IsString, IsOptional, IsArray, IsInt, Min, Max } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

// ═══════════════════════════════════════════
// Query DTOs
// ═══════════════════════════════════════════

export class ScanBreakpointsQueryDto {
  @ApiProperty({ description: '人设标签（如 "冷酷"）' })
  @IsString()
  trait: string;

  @ApiPropertyOptional({ description: '冲突标签，逗号分隔' })
  @IsOptional()
  @IsString()
  conflict_tags?: string;
}

export class DiagnosisHistoryQueryDto {
  @ApiPropertyOptional({ description: '返回条数，默认 10，最大 50' })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(50)
  limit?: number;
}

export class RunDiagnosisQueryDto {
  @ApiPropertyOptional({ description: '要扫描的人设标签，逗号分隔，默认全部' })
  @IsOptional()
  @IsString()
  traits?: string;
}

// ═══════════════════════════════════════════
// Body DTOs
// ═══════════════════════════════════════════

export class RefactorProposalRequestDto {
  @ApiProperty({ description: '事件 ID' })
  @IsString()
  event_id: string;

  @ApiProperty({ description: '作者意图' })
  @IsString()
  author_intent: string;

  @ApiProperty({ description: '当前事件摘要' })
  @IsString()
  current_event_summary: string;

  @ApiProperty({ description: '当前标签列表' })
  @IsArray()
  @IsString({ each: true })
  current_tags: string[];

  @ApiPropertyOptional({ description: '用户自定义提示词' })
  @IsOptional()
  @IsString()
  user_prompt?: string;
}

export class ApplyMutationRequestDto {
  @ApiProperty({ description: '事件 ID' })
  @IsString()
  event_id: string;

  @ApiProperty({ description: 'mutation 列表' })
  @IsArray()
  mutations: Array<{
    type: string;
    tag?: string;
    new_summary?: string;
    old?: string;
    new?: string;
  }>;

  @ApiPropertyOptional({ description: '修改原因' })
  @IsOptional()
  @IsString()
  reason?: string;
}

// ═══════════════════════════════════════════
// Response DTOs
// ═══════════════════════════════════════════

export interface LogicBreakpoint {
  event_id: string;
  chapter: number;
  reason: string;
  tags: string[];
  breakpoint_type: 'OOC' | 'CHARACTER_BREAKOUT' | 'SCAR_TRIGGERED';
  related_scar_id?: string;
  breakout_reason?: string;
  character_id?: string;
}

export interface RefactorProposalResponse {
  natural_language_suggestion: string;
  suggested_mutations: Array<{ type: string; tag?: string; new_summary?: string }>;
  suggested_tags: string[];
  reasoning: string;
}

export interface ApplyMutationResponse {
  success: boolean;
  updated_event: any;
  applied_mutations: Array<{ type: string; applied: boolean; message?: string }>;
}

export interface DiagnosisResponse {
  id: string;
  novel_id: string;
  trigger_reason: string;
  trait: string;
  conflict_tags: string[];
  breakpoints: LogicBreakpoint[];
  breakpoint_count: number;
  status: string;
  resolved: number;
  resolved_at?: string;
  resolved_by?: string;
  error_message?: string;
  context_patch?: string;
  total_words_at_run: number;
  created_at: string;
}
