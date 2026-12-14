import { ApiProperty } from '@nestjs/swagger';
import { IsString, IsNotEmpty, IsOptional, IsInt, IsBoolean, Min, IsIn } from 'class-validator';
import { RoutingStrategy } from '../token.entity';

export class CreateTokenDto {
  @ApiProperty({ description: '令牌名称' })
  @IsString() @IsNotEmpty()
  name: string;

  @ApiProperty({ description: '用户 ID', required: false })
  @IsInt() @IsOptional()
  userId?: number;

  @ApiProperty({ description: '无限额度', default: true })
  @IsBoolean() @IsOptional()
  unlimitedQuota?: boolean;

  @ApiProperty({ description: '剩余额度', default: 0 })
  @IsInt() @Min(0) @IsOptional()
  remainQuota?: number;

  @ApiProperty({ description: '过期时间 (时间戳，-1=永不过期)', default: -1 })
  @IsInt() @Min(-1) @IsOptional()
  expiredTime?: number;

  @ApiProperty({ description: '允许的模型列表 (逗号分隔)', required: false })
  @IsString() @IsOptional()
  models?: string;

  @ApiProperty({ description: 'IP 白名单 (逗号分隔)', required: false })
  @IsString() @IsOptional()
  subnet?: string;

  @ApiProperty({ description: '备注（用途说明）', required: false })
  @IsString() @IsOptional()
  remark?: string;

  @ApiProperty({ description: '每日配额 (0=不限制)', default: 0, required: false })
  @IsInt() @Min(0) @IsOptional()
  dailyQuota?: number;

  @ApiProperty({ description: '每月配额 (0=不限制)', default: 0, required: false })
  @IsInt() @Min(0) @IsOptional()
  monthlyQuota?: number;

  @ApiProperty({ description: '每分钟请求限制 (0=不限制)', default: 0, required: false })
  @IsInt() @Min(0) @IsOptional()
  rpmLimit?: number;

  @ApiProperty({ description: '每分钟 Token 限制 (0=不限制)', default: 0, required: false })
  @IsInt() @Min(0) @IsOptional()
  tpmLimit?: number;

  @ApiProperty({ description: '路由策略', enum: RoutingStrategy, default: RoutingStrategy.WEIGHTED_RANDOM, required: false })
  @IsIn(Object.values(RoutingStrategy)) @IsOptional()
  routingStrategy?: RoutingStrategy;

  @ApiProperty({ description: '对外模型名称 (API 调用方使用的 model 参数)', required: false })
  @IsString() @IsOptional()
  modelName?: string;

  @ApiProperty({ description: '关联用户 ID (UUID)', required: false })
  @IsString() @IsOptional()
  linkedUserId?: string;

  @ApiProperty({ description: '关联用户角色', required: false })
  @IsString() @IsOptional()
  linkedUserRole?: string;
}

export class UpdateTokenDto {
  @ApiProperty({ description: '令牌名称', required: false })
  @IsString() @IsOptional()
  name?: string;

  @ApiProperty({ description: '状态 (1=启用, 2=禁用, 3=过期, 4=用尽)', required: false })
  @IsInt() @Min(1) @IsOptional()
  status?: number;

  @ApiProperty({ description: '无限额度', required: false })
  @IsBoolean() @IsOptional()
  unlimitedQuota?: boolean;

  @ApiProperty({ description: '剩余额度', required: false })
  @IsInt() @Min(0) @IsOptional()
  remainQuota?: number;

  @ApiProperty({ description: '过期时间', required: false })
  @IsInt() @Min(-1) @IsOptional()
  expiredTime?: number;

  @ApiProperty({ description: '允许的模型列表', required: false })
  @IsString() @IsOptional()
  models?: string;

  @ApiProperty({ description: 'IP 白名单', required: false })
  @IsString() @IsOptional()
  subnet?: string;

  @ApiProperty({ description: '备注（用途说明）', required: false })
  @IsString() @IsOptional()
  remark?: string;

  @ApiProperty({ description: '每日配额', required: false })
  @IsInt() @Min(0) @IsOptional()
  dailyQuota?: number;

  @ApiProperty({ description: '每月配额', required: false })
  @IsInt() @Min(0) @IsOptional()
  monthlyQuota?: number;

  @ApiProperty({ description: '每分钟请求限制 (0=不限制)', required: false })
  @IsInt() @Min(0) @IsOptional()
  rpmLimit?: number;

  @ApiProperty({ description: '每分钟 Token 限制 (0=不限制)', required: false })
  @IsInt() @Min(0) @IsOptional()
  tpmLimit?: number;

  @ApiProperty({ description: '路由策略', enum: RoutingStrategy, required: false })
  @IsIn(Object.values(RoutingStrategy)) @IsOptional()
  routingStrategy?: RoutingStrategy;

  @ApiProperty({ description: '对外模型名称', required: false })
  @IsString() @IsOptional()
  modelName?: string;

  @ApiProperty({ description: '关联用户 ID (UUID)', required: false })
  @IsString() @IsOptional()
  linkedUserId?: string;

  @ApiProperty({ description: '关联用户角色', required: false })
  @IsString() @IsOptional()
  linkedUserRole?: string;
}
