import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn } from 'typeorm';
import { ApiProperty } from '@nestjs/swagger';

@Entity('models')
export class Model {
  @ApiProperty({ description: '模型 ID' })
  @PrimaryGeneratedColumn()
  id: number;

  @ApiProperty({ description: '模型名称' })
  @Column({ type: 'varchar', length: 200 })
  name: string;

  @ApiProperty({ description: '模型类型 (chat/embedding/image/audio/video/multimodal)' })
  @Column({ type: 'varchar', length: 50 })
  type: string;

  @ApiProperty({ description: '渠道类型 (openai/anthropic/local)' })
  @Column({ type: 'varchar', length: 50, default: 'openai' })
  channelType: string;

  @ApiProperty({ description: '提供商', required: false })
  @Column({ type: 'varchar', length: 100, nullable: true })
  provider: string;

  @ApiProperty({ description: '缓存命中价格 (每 1M tokens)', required: false })
  @Column({ name: 'cache_hit_price', type: 'real', default: 0 })
  cacheHitPrice: number;

  @ApiProperty({ description: '缓存未命中价格 (每 1M tokens)', required: false })
  @Column({ name: 'cache_miss_price', type: 'real', default: 0 })
  cacheMissPrice: number;

  @ApiProperty({ description: '输出价格 (每 1M tokens)', required: false })
  @Column({ name: 'price_output', type: 'real', default: 0 })
  outputPrice: number;

  @ApiProperty({ description: '货币类型 (USD/CNY)', required: false })
  @Column({ type: 'varchar', length: 10, default: 'USD' })
  currency: string;

  @ApiProperty({ description: '上下文窗口大小', required: false })
  @Column({ name: 'max_context', type: 'int', nullable: true })
  contextWindow: number;

  @ApiProperty({ description: '最大输出长度', required: false })
  @Column({ name: 'max_output', type: 'int', nullable: true })
  maxOutput: number;

  @ApiProperty({ description: 'Base URL (模型接口地址)', required: false })
  @Column({ type: 'varchar', length: 500, nullable: true })
  baseUrl: string;

  @ApiProperty({ description: '支持的模型名称列表 (JSON 数组)', required: false })
  @Column({ type: 'jsonb', nullable: true, default: () => "'[]'" })
  supportedModels: string[];

  @ApiProperty({ description: '是否支持函数调用' })
  @Column({ name: 'support_function', type: 'boolean', default: false })
  supportFunction: boolean;

  @ApiProperty({ description: '是否支持流式输出' })
  @Column({ name: 'support_stream', type: 'boolean', default: true })
  supportStream: boolean;

  @ApiProperty({ description: '是否启用' })
  @Column({ type: 'int', default: 1 })
  status: number;

  @CreateDateColumn()
  createdAt: Date;
}
