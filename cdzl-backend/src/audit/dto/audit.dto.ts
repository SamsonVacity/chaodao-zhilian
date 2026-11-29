/**
 * 操作审计 DTO
 *
 * QueryAuditDto — 查询操作日志参数
 * StatsQueryDto — 统计参数
 * PurgeAuditDto — 清理过期日志参数
 */
import { ApiPropertyOptional, ApiProperty } from '@nestjs/swagger';
import { IsOptional, IsString, IsBoolean, IsInt, Min, Max } from 'class-validator';
import { Type } from 'class-transformer';

/** 查询操作日志 DTO */
export class QueryAuditDto {
  @ApiPropertyOptional({ description: '页码', default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;

  @ApiPropertyOptional({ description: '每页条数', default: 50, maximum: 200 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(200)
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

  @ApiPropertyOptional({ description: '按资源 ID 筛选' })
  @IsOptional()
  @IsString()
  resourceId?: string;

  @ApiPropertyOptional({ description: '按来源筛选', example: 'web', enum: ['web', 'feishu', 'api', 'system'] })
  @IsOptional()
  @IsString()
  source?: string;

  @ApiPropertyOptional({ description: '按结果筛选', enum: ['success', 'failure'] })
  @IsOptional()
  @IsString()
  status?: string;

  @ApiPropertyOptional({ description: '按风险等级筛选', enum: ['low', 'medium', 'high', 'critical'] })
  @IsOptional()
  @IsString()
  severity?: string;

  @ApiPropertyOptional({ description: '按 HTTP 方法筛选', example: 'DELETE' })
  @IsOptional()
  @IsString()
  method?: string;

  @ApiPropertyOptional({ description: '按 IP 筛选' })
  @IsOptional()
  @IsString()
  ip?: string;

  @ApiPropertyOptional({ description: '按请求追踪 ID 筛选（查同一次请求的全部记录）' })
  @IsOptional()
  @IsString()
  requestId?: string;

  @ApiPropertyOptional({ description: '关键字：模糊匹配操作者/对象名/资源ID/IP/路径/失败原因/详情' })
  @IsOptional()
  @IsString()
  keyword?: string;

  @ApiPropertyOptional({ description: '开始日期 (ISO 格式)', example: '2026-06-01' })
  @IsOptional()
  @IsString()
  startDate?: string;

  @ApiPropertyOptional({ description: '结束日期 (ISO 格式)', example: '2026-06-18' })
  @IsOptional()
  @IsString()
  endDate?: string;

  @ApiPropertyOptional({ description: '排序字段', enum: ['createdAt', 'durationMs', 'severity', 'statusCode'] })
  @IsOptional()
  @IsString()
  sortBy?: string;

  @ApiPropertyOptional({ description: '排序方向', enum: ['ASC', 'DESC'] })
  @IsOptional()
  @IsString()
  sortOrder?: string;
}

/** 统计参数 */
export class StatsQueryDto {
  @ApiPropertyOptional({ description: '开始日期 (ISO 格式)', example: '2026-06-01' })
  @IsOptional()
  @IsString()
  startDate?: string;

  @ApiPropertyOptional({ description: '结束日期 (ISO 格式)', example: '2026-06-18' })
  @IsOptional()
  @IsString()
  endDate?: string;

  @ApiPropertyOptional({ description: '按用户 UUID 筛选' })
  @IsOptional()
  @IsString()
  userId?: string;
}

/** 清理过期日志参数 */
export class PurgeAuditDto {
  @ApiProperty({ description: '清理该日期之前的日志', example: '2025-01-01' })
  @IsString()
  beforeDate: string;

  @ApiPropertyOptional({ description: '只预览不删除，默认 true', default: true })
  @IsOptional()
  @IsBoolean()
  dryRun?: boolean;
}
