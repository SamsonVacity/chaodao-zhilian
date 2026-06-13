import { ApiProperty } from '@nestjs/swagger';
import { IsString, IsNotEmpty, IsOptional, IsInt, IsNumber, Min, Max, IsIn } from 'class-validator';
import { RoutingStrategy } from '../channel.entity';

export class CreateChannelDto {
  @ApiProperty({ description: '渠道名称' })
  @IsString() @IsNotEmpty()
  name: string;

  @ApiProperty({ description: '渠道类型 (openai, anthropic, local 等)' })
  @IsString() @IsNotEmpty()
  type: string;

  @ApiProperty({ description: 'API Key', required: false })
  @IsString() @IsOptional()
  key?: string;

  @ApiProperty({ description: 'API 基础 URL', required: false })
  @IsString() @IsOptional()
  baseUrl?: string;

  @ApiProperty({ description: '支持的模型列表 (逗号分隔)', required: false })
  @IsString() @IsOptional()
  models?: string;

  @ApiProperty({ description: '分组 (逗号分隔多组)', required: false })
  @IsString() @IsOptional()
  group?: string;

  @ApiProperty({ description: '模型映射 (JSON)', required: false })
  @IsString() @IsOptional()
  modelMapping?: string;

  @ApiProperty({ description: '额外配置 (JSON)', required: false })
  @IsString() @IsOptional()
  config?: string;

  @ApiProperty({ description: '权重 (0-100)', required: false })
  @IsInt() @Min(0) @Max(100) @IsOptional()
  weight?: number;

  @ApiProperty({ description: '备注', required: false })
  @IsString() @IsOptional()
  remark?: string;

  @ApiProperty({ description: '状态 (1=启用, 2=手动禁用, 3=自动禁用)', required: false })
  @IsInt() @Min(0) @Max(3) @IsOptional()
  status?: number;

  @ApiProperty({ description: '优先级', required: false })
  @IsInt() @Min(0) @IsOptional()
  priority?: number;

  @ApiProperty({ description: '路由策略', enum: RoutingStrategy, required: false })
  @IsIn(Object.values(RoutingStrategy)) @IsOptional()
  routingStrategy?: RoutingStrategy;

  @ApiProperty({ description: 'RPM 限制 (每分钟请求数，0=不限)', required: false })
  @IsInt() @Min(0) @IsOptional()
  rpmLimit?: number;

  @ApiProperty({ description: 'TPM 限制 (每分钟 token 数，0=不限)', required: false })
  @IsInt() @Min(0) @IsOptional()
  tpmLimit?: number;
}

export class UpdateChannelDto {
  @ApiProperty({ description: '渠道名称', required: false })
  @IsString() @IsOptional()
  name?: string;

  @ApiProperty({ description: '渠道类型', required: false })
  @IsString() @IsOptional()
  type?: string;

  @ApiProperty({ description: 'API Key', required: false })
  @IsString() @IsOptional()
  key?: string;

  @ApiProperty({ description: 'API 基础 URL', required: false })
  @IsString() @IsOptional()
  baseUrl?: string;

  @ApiProperty({ description: '支持的模型列表', required: false })
  @IsString() @IsOptional()
  models?: string;

  @ApiProperty({ description: '分组', required: false })
  @IsString() @IsOptional()
  group?: string;

  @ApiProperty({ description: '模型映射 (JSON)', required: false })
  @IsString() @IsOptional()
  modelMapping?: string;

  @ApiProperty({ description: '额外配置 (JSON)', required: false })
  @IsString() @IsOptional()
  config?: string;

  @ApiProperty({ description: '权重', required: false })
  @IsInt() @Min(0) @Max(100) @IsOptional()
  weight?: number;

  @ApiProperty({ description: '备注', required: false })
  @IsString() @IsOptional()
  remark?: string;

  @ApiProperty({ description: '状态', required: false })
  @IsInt() @Min(0) @Max(3) @IsOptional()
  status?: number;

  @ApiProperty({ description: '优先级', required: false })
  @IsInt() @Min(0) @IsOptional()
  priority?: number;

  @ApiProperty({ description: '余额', required: false })
  @IsNumber() @IsOptional()
  balance?: number;

  @ApiProperty({ description: '路由策略', enum: RoutingStrategy, required: false })
  @IsIn(Object.values(RoutingStrategy)) @IsOptional()
  routingStrategy?: RoutingStrategy;

  @ApiProperty({ description: 'RPM 限制 (每分钟请求数，0=不限)', required: false })
  @IsInt() @Min(0) @IsOptional()
  rpmLimit?: number;

  @ApiProperty({ description: 'TPM 限制 (每分钟 token 数，0=不限)', required: false })
  @IsInt() @Min(0) @IsOptional()
  tpmLimit?: number;
}
