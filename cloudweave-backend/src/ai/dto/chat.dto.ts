import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsString, IsOptional, IsIn, IsInt, IsNumber, Min, Max, IsArray, ValidateNested } from 'class-validator';
import { Type } from 'class-transformer';

export class ChatMessageDto {
  @ApiProperty({ enum: ['user', 'assistant', 'system'] })
  @IsString()
  role: 'user' | 'assistant' | 'system';

  @ApiProperty()
  @IsString()
  content: string;
}

export class ChatDto {
  @ApiProperty({ description: '用户提示词', example: '请写第3章的正文...' })
  @IsString()
  prompt: string;

  @ApiPropertyOptional({ description: '系统提示词', example: '你是一位网络小说写手' })
  @IsOptional()
  @IsString()
  systemPrompt?: string;

  @ApiPropertyOptional({ description: '上下文信息（大纲、世界观等）' })
  @IsOptional()
  @IsString()
  context?: string;

  @ApiPropertyOptional({ description: '对话历史', type: [ChatMessageDto] })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ChatMessageDto)
  history?: ChatMessageDto[];

  @ApiPropertyOptional({
    description: '使用的模型',
    example: 'mimo-v2.5-pro',
    default: 'mimo-v2.5-pro',
  })
  @IsOptional()
  @IsString()
  model?: string;

  @ApiPropertyOptional({ description: '温度（0-1）', example: 0.8, default: 0.8 })
  @IsOptional()
  @IsNumber()
  temperature?: number;

  @ApiPropertyOptional({ description: '最大输出 token 数', example: 2000, default: 2000 })
  @IsOptional()
  @IsInt()
  @Min(100)
  @Max(8000)
  maxTokens?: number;
}
