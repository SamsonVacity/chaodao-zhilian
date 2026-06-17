import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, Index } from 'typeorm';
import { ApiProperty } from '@nestjs/swagger';

/**
 * 渠道健康检查历史记录
 */
@Entity('channel_health_logs')
export class ChannelHealthLog {
  @ApiProperty({ description: '记录 ID' })
  @PrimaryGeneratedColumn()
  id: number;

  @ApiProperty({ description: '渠道 ID' })
  @Column({ type: 'int' })
  @Index()
  channelId: number;

  @ApiProperty({ description: '渠道名称 (冗余字段，方便查询)' })
  @Column({ type: 'varchar', length: 100 })
  channelName: string;

  @ApiProperty({ description: '健康状态: good/warning/bad' })
  @Column({ type: 'varchar', length: 20 })
  status: string;

  @ApiProperty({ description: '响应时间 (ms)', required: false })
  @Column({ type: 'int', nullable: true })
  responseTime: number;

  @ApiProperty({ description: '是否成功', required: false })
  @Column({ type: 'boolean', nullable: true })
  success: boolean;

  @ApiProperty({ description: '错误信息', required: false })
  @Column({ type: 'text', nullable: true })
  errorMessage: string;

  @ApiProperty({ description: '检查类型: manual/auto/scheduled' })
  @Column({ type: 'varchar', length: 20, default: 'manual' })
  checkType: string;

  @ApiProperty({ description: '检查时间' })
  @CreateDateColumn({ name: 'createdAt' })
  checkedAt: Date;
}
