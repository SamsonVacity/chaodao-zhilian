import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsString, IsOptional, IsIn, IsUUID } from 'class-validator';

export class AgentGenerateDto {
  @ApiProperty({
    description: 'Agent 类型',
    enum: ['concept', 'character', 'outliner', 'writer', 'reviewer', 'polisher'],
  })
  @IsString()
  @IsIn(['concept', 'character', 'outliner', 'writer', 'reviewer', 'polisher'])
  type: string;

  @ApiProperty({ description: '项目 ID' })
  @IsUUID()
  projectId: string;

  @ApiPropertyOptional({ description: '用户输入内容' })
  @IsOptional()
  @IsString()
  input?: string;

  @ApiPropertyOptional({ description: '章节 ID（写手/审阅/润色时需要）' })
  @IsOptional()
  @IsUUID()
  chapterId?: string;

  @ApiPropertyOptional({ description: '使用的模型' })
  @IsOptional()
  @IsString()
  model?: string;
}
