/**
 * 操作审计 DTO
 *
 * QueryAuditDto — 查询操作日志参数
 */
import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString } from 'class-validator';

/** 查询操作日志 DTO */
export class QueryAuditDto {
  @ApiPropertyOptional({ description: '页码', default: 1 })
  @IsOptional()
  page?: number;

  @ApiPropertyOptional({ description: '每页条数', default: 50 })
  @IsOptional()
  limit?: number;

  @ApiPropertyOptional({ description: '按用户 UUID 筛选' })
  @IsOptional()
  @IsString()
  userId?: string;

  @ApiPropertyOptional({ description: '按操作类型筛选', example: 'create' })
  @IsOptional()
  @IsString()
  action?: string;

  @ApiPropertyOptional({ description: '按资源类型筛选', example: 'user' })
  @IsOptional()
  @IsString()
  resource?: string;

  @ApiPropertyOptional({ description: '开始日期 (ISO 格式)', example: '2026-06-01' })
  @IsOptional()
  @IsString()
  startDate?: string;

  @ApiPropertyOptional({ description: '结束日期 (ISO 格式)', example: '2026-06-18' })
  @IsOptional()
  @IsString()
  endDate?: string;

  @ApiPropertyOptional({ description: '按来源筛选', example: 'web', enum: ['web', 'feishu', 'api'] })
  @IsOptional()
  @IsString()
  source?: string;
}
