import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  Index,
} from 'typeorm';
import { ApiProperty } from '@nestjs/swagger';

@Entity('server_metrics')
@Index(['serverId', 'recordedAt'])
export class ServerMetric {
  @ApiProperty({ description: '记录 ID' })
  @PrimaryGeneratedColumn()
  id: number;

  @ApiProperty({ description: '服务器标识' })
  @Index()
  @Column({ type: 'varchar', length: 100 })
  serverId: string;

  @ApiProperty({ description: '服务器名称' })
  @Column({ type: 'varchar', length: 200, nullable: true })
  serverName: string;

  // CPU
  @ApiProperty({ description: 'CPU 使用率 (%)' })
  @Column({ type: 'float', nullable: true })
  cpuUsage: number;

  @ApiProperty({ description: 'CPU 核心数' })
  @Column({ type: 'int', nullable: true })
  cpuCores: number;

  @ApiProperty({ description: 'CPU 负载 (1min)' })
  @Column({ type: 'float', nullable: true })
  loadAverage1m: number;

  @ApiProperty({ description: 'CPU 负载 (5min)' })
  @Column({ type: 'float', nullable: true })
  loadAverage5m: number;

  @ApiProperty({ description: 'CPU 负载 (15min)' })
  @Column({ type: 'float', nullable: true })
  loadAverage15m: number;

  // Memory
  @ApiProperty({ description: '内存总量 (bytes)' })
  @Column({ type: 'bigint', nullable: true })
  memoryTotal: number;

  @ApiProperty({ description: '内存已用 (bytes)' })
  @Column({ type: 'bigint', nullable: true })
  memoryUsed: number;

  @ApiProperty({ description: '内存使用率 (%)' })
  @Column({ type: 'float', nullable: true })
  memoryUsagePercent: number;

  // Disk
  @ApiProperty({ description: '磁盘总量 (bytes)' })
  @Column({ type: 'bigint', nullable: true })
  diskTotal: number;

  @ApiProperty({ description: '磁盘已用 (bytes)' })
  @Column({ type: 'bigint', nullable: true })
  diskUsed: number;

  @ApiProperty({ description: '磁盘使用率 (%)' })
  @Column({ type: 'float', nullable: true })
  diskUsagePercent: number;

  // Network
  @ApiProperty({ description: '网络接收 (bytes/s)' })
  @Column({ type: 'bigint', nullable: true })
  networkRxBytes: number;

  @ApiProperty({ description: '网络发送 (bytes/s)' })
  @Column({ type: 'bigint', nullable: true })
  networkTxBytes: number;

  @ApiProperty({ description: '服务器运行时间 (秒)' })
  @Column({ type: 'int', nullable: true })
  uptime: number;

  @ApiProperty({ description: '记录时间' })
  @CreateDateColumn()
  recordedAt: Date;
}