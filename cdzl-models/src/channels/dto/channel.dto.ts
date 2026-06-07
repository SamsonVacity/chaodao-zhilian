import { ApiProperty } from '@nestjs/swagger';
import { IsString, IsNotEmpty, IsOptional, IsInt, Min, Max } from 'class-validator';

export class CreateChannelDto {
  @ApiProperty({ description: '渠道名称' })
  @IsString()
  @IsNotEmpty()
  name: string;

  @ApiProperty({ description: '渠道类型 (1=OpenAI, 2=Claude, 3=Gemini, ...)' })
  @IsInt()
  @Min(1)
  type: number;

  @ApiProperty({ description: 'API Key' })
  @IsString()
  @IsNotEmpty()
  key: string;

  @ApiProperty({ description: 'API 基础 URL', required: false })
  @IsString()
  @IsOptional()
  baseUrl?: string;

  @ApiProperty({ description: '支持的模型列表 (JSON 数组)', required: false })
  @IsString()
  @IsOptional()
  models?: string;

  @ApiProperty({ description: '状态 (0=禁用, 1=启用)', default: 1 })
  @IsInt()
  @Min(0)
  @Max(1)
  @IsOptional()
  status?: number;

  @ApiProperty({ description: '优先级', default: 0 })
  @IsInt()
  @Min(0)
  @IsOptional()
  priority?: number;
}

export class UpdateChannelDto {
  @ApiProperty({ description: '渠道名称', required: false })
  @IsString()
  @IsOptional()
  name?: string;

  @ApiProperty({ description: '渠道类型', required: false })
  @IsInt()
  @Min(1)
  @IsOptional()
  type?: number;

  @ApiProperty({ description: 'API Key', required: false })
  @IsString()
  @IsOptional()
  key?: string;

  @ApiProperty({ description: 'API 基础 URL', required: false })
  @IsString()
  @IsOptional()
  baseUrl?: string;

  @ApiProperty({ description: '支持的模型列表', required: false })
  @IsString()
  @IsOptional()
  models?: string;

  @ApiProperty({ description: '状态', required: false })
  @IsInt()
  @Min(0)
  @Max(1)
  @IsOptional()
  status?: number;

  @ApiProperty({ description: '优先级', required: false })
  @IsInt()
  @Min(0)
  @IsOptional()
  priority?: number;
}
