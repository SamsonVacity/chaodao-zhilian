/**
 * 操作审计 DTO
 *
 * QueryAuditDto — 查询操作日志参数
 */
import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, IsNumber } from 'class-validator';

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
}
