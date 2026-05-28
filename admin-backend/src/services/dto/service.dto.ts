/**
 * 服务管理 DTO
 *
 * CreateServiceDto       — 注册服务参数
 * UpdateServiceDto       — 更新服务参数
 * UpdateServiceStatusDto — 更新服务状态参数
 */
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsString, IsOptional, IsNumber } from 'class-validator';

/** 注册服务 DTO */
export class CreateServiceDto {
  @ApiProperty({ description: '服务标识', example: 'user-center' })
  @IsString()
  name: string;

  @ApiPropertyOptional({ description: '服务显示名', example: '用户中心' })
  @IsOptional()
  @IsString()
  displayName?: string;

  @ApiPropertyOptional({ description: '服务描述' })
  @IsOptional()
  @IsString()
  description?: string;

  @ApiProperty({ description: '服务访问 URL', example: 'https://user.example.com' })
  @IsString()
  url: string;

  @ApiPropertyOptional({ description: '内网地址', example: 'http://10.0.0.1:8080' })
  @IsOptional()
  @IsString()
  internalEndpoint?: string;

  @ApiPropertyOptional({ description: '健康检查 URL' })
  @IsOptional()
  @IsString()
  healthCheckUrl?: string;

  @ApiPropertyOptional({ description: '图标 URL' })
  @IsOptional()
  @IsString()
  iconUrl?: string;

  @ApiPropertyOptional({ description: '排序权重', default: 0 })
  @IsOptional()
  @IsNumber()
  sortOrder?: number;
}

/** 更新服务 DTO */
export class UpdateServiceDto {
  @ApiPropertyOptional({ description: '服务显示名' })
  @IsOptional()
  @IsString()
  displayName?: string;

  @ApiPropertyOptional({ description: '服务描述' })
  @IsOptional()
  @IsString()
  description?: string;

  @ApiPropertyOptional({ description: '服务访问 URL' })
  @IsOptional()
  @IsString()
  url?: string;

  @ApiPropertyOptional({ description: '内网地址' })
  @IsOptional()
  @IsString()
  internalEndpoint?: string;

  @ApiPropertyOptional({ description: '健康检查 URL' })
  @IsOptional()
  @IsString()
  healthCheckUrl?: string;

  @ApiPropertyOptional({ description: '图标 URL' })
  @IsOptional()
  @IsString()
  iconUrl?: string;

  @ApiPropertyOptional({ description: '排序权重' })
  @IsOptional()
  @IsNumber()
  sortOrder?: number;
}

/** 更新服务状态 DTO */
export class UpdateServiceStatusDto {
  @ApiProperty({ description: '服务状态', enum: ['active', 'inactive', 'error', 'maintenance'] })
  @IsString()
  status: string;
}
