import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsString, IsOptional, IsNumber } from 'class-validator';

export class RecordMetricDto {
  @ApiProperty({ description: '服务器标识' })
  @IsString()
  serverId: string;

  @ApiPropertyOptional({ description: '服务器名称' })
  @IsOptional()
  @IsString()
  serverName?: string;

  @ApiPropertyOptional({ description: 'CPU 使用率 (%)' })
  @IsOptional()
  @IsNumber()
  cpuUsage?: number;

  @ApiPropertyOptional({ description: 'CPU 核心数' })
  @IsOptional()
  @IsNumber()
  cpuCores?: number;

  @ApiPropertyOptional({ description: 'CPU 负载 (1min)' })
  @IsOptional()
  @IsNumber()
  loadAverage1m?: number;

  @ApiPropertyOptional({ description: 'CPU 负载 (5min)' })
  @IsOptional()
  @IsNumber()
  loadAverage5m?: number;

  @ApiPropertyOptional({ description: 'CPU 负载 (15min)' })
  @IsOptional()
  @IsNumber()
  loadAverage15m?: number;

  @ApiPropertyOptional({ description: '内存总量 (bytes)' })
  @IsOptional()
  @IsNumber()
  memoryTotal?: number;

  @ApiPropertyOptional({ description: '内存已用 (bytes)' })
  @IsOptional()
  @IsNumber()
  memoryUsed?: number;

  @ApiPropertyOptional({ description: '内存使用率 (%)' })
  @IsOptional()
  @IsNumber()
  memoryUsagePercent?: number;

  @ApiPropertyOptional({ description: '磁盘总量 (bytes)' })
  @IsOptional()
  @IsNumber()
  diskTotal?: number;

  @ApiPropertyOptional({ description: '磁盘已用 (bytes)' })
  @IsOptional()
  @IsNumber()
  diskUsed?: number;

  @ApiPropertyOptional({ description: '磁盘使用率 (%)' })
  @IsOptional()
  @IsNumber()
  diskUsagePercent?: number;

  @ApiPropertyOptional({ description: '网络接收 (bytes/s)' })
  @IsOptional()
  @IsNumber()
  networkRxBytes?: number;

  @ApiPropertyOptional({ description: '网络发送 (bytes/s)' })
  @IsOptional()
  @IsNumber()
  networkTxBytes?: number;

  @ApiPropertyOptional({ description: '服务器运行时间 (秒)' })
  @IsOptional()
  @IsNumber()
  uptime?: number;
}