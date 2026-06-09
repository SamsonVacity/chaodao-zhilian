/**
 * 权限管理 DTO
 *
 * UpsertPermissionDto     — 设置单条权限参数
 * BatchUpsertPermissionDto — 批量设置权限参数
 * QueryPermissionDto       — 查询权限参数
 */
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsString, IsOptional, IsArray, ValidateNested, IsEnum, IsUUID } from 'class-validator';
import { Type } from 'class-transformer';
import { PermissionLevel } from '../entities/service-permission.entity';

/** 设置单条权限 DTO */
export class UpsertPermissionDto {
  @ApiProperty({ description: '用户 UUID' })
  @IsUUID()
  userId: string;

  @ApiProperty({ description: '服务 UUID' })
  @IsUUID()
  serviceId: string;

  @ApiProperty({ description: '权限级别', enum: PermissionLevel })
  @IsEnum(PermissionLevel)
  level: PermissionLevel;

  @ApiPropertyOptional({ description: '授权人 UUID' })
  @IsOptional()
  @IsUUID()
  grantedBy?: string;
}

/** 批量权限项 DTO */
export class BatchPermissionItemDto {
  @ApiProperty({ description: '用户 UUID' })
  @IsUUID()
  userId: string;

  @ApiProperty({ description: '服务 UUID' })
  @IsUUID()
  serviceId: string;

  @ApiProperty({ description: '权限级别', enum: PermissionLevel })
  @IsEnum(PermissionLevel)
  level: PermissionLevel;
}

/** 批量设置权限 DTO */
export class BatchUpsertPermissionDto {
  @ApiProperty({ description: '权限列表', type: [BatchPermissionItemDto] })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => BatchPermissionItemDto)
  items: BatchPermissionItemDto[];

  @ApiPropertyOptional({ description: '授权人 UUID' })
  @IsOptional()
  @IsUUID()
  grantedBy?: string;
}

/** 查询权限 DTO */
export class QueryPermissionDto {
  @ApiPropertyOptional({ description: '页码', default: 1 })
  @IsOptional()
  page?: number;

  @ApiPropertyOptional({ description: '每页条数', default: 50 })
  @IsOptional()
  limit?: number;

  @ApiPropertyOptional({ description: '按用户 UUID 筛选' })
  @IsOptional()
  @IsUUID()
  userId?: string;

  @ApiPropertyOptional({ description: '按服务 UUID 筛选' })
  @IsOptional()
  @IsUUID()
  serviceId?: string;
}
