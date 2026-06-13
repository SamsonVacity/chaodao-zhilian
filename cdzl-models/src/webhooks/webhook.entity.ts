import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, UpdateDateColumn } from 'typeorm';
import { ApiProperty } from '@nestjs/swagger';

export enum WebhookEvent {
  REQUEST_SUCCESS = 'request.success',
  REQUEST_FAILED = 'request.failed',
  CHANNEL_DISABLED = 'channel.disabled',
  CHANNEL_RECOVERED = 'channel.recovered',
  TOKEN_EXHAUSTED = 'token.exhausted',
  QUOTA_WARNING = 'quota.warning',
}

@Entity('webhooks')
export class Webhook {
  @ApiProperty()
  @PrimaryGeneratedColumn()
  id: number;

  @ApiProperty({ description: 'Webhook 名称' })
  @Column({ type: 'varchar', length: 100 })
  name: string;

  @ApiProperty({ description: '回调 URL' })
  @Column({ type: 'varchar', length: 500 })
  url: string;

  @ApiProperty({ description: '订阅事件 (JSON 数组)' })
  @Column({ type: 'text' })
  events: string;

  @ApiProperty({ description: '密钥 (用于签名验证)' })
  @Column({ type: 'varchar', length: 200, nullable: true })
  secret: string;

  @ApiProperty({ description: '启用状态' })
  @Column({ type: 'boolean', default: true })
  enabled: boolean;

  @ApiProperty({ description: '失败次数' })
  @Column({ type: 'int', default: 0 })
  failureCount: number;

  @ApiProperty({ description: '最后触发时间' })
  @Column({ type: 'datetime', nullable: true })
  lastTriggeredAt: Date;

  @ApiProperty({ description: '最后成功时间' })
  @Column({ type: 'datetime', nullable: true })
  lastSuccessAt: Date;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
