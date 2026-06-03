import { IsString, IsOptional, IsObject } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class CreateAgentTaskDto {
  @ApiProperty({ description: 'Agent 类型', example: 'outliner', enum: ['outliner', 'writer', 'reviewer', 'polisher'] })
  @IsString()
  agentType: string;

  @ApiProperty({ description: '任务输入', required: false })
  @IsOptional()
  @IsObject()
  input?: Record<string, any>;

  @ApiProperty({ description: '目标节点 ID', required: false })
  @IsOptional()
  @IsString()
  targetNodeId?: string;
}

export class UpdateAgentTaskDto {
  @ApiProperty({ description: '任务状态', required: false, enum: ['pending', 'running', 'completed', 'failed'] })
  @IsOptional()
  @IsString()
  status?: string;

  @ApiProperty({ description: '任务输出', required: false })
  @IsOptional()
  @IsObject()
  output?: Record<string, any>;

  @ApiProperty({ description: '错误信息', required: false })
  @IsOptional()
  @IsString()
  error?: string;
}
