import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, UpdateDateColumn } from 'typeorm';
import { ApiProperty } from '@nestjs/swagger';

export enum ChannelStatus {
  ENABLED = 1,
  MANUALLY_DISABLED = 2,
  AUTO_DISABLED = 3,
}

export enum RoutingStrategy {
  /** 加权随机（默认，现有行为） */
  WEIGHTED_RANDOM = 'weighted-random',
  /** 选当前并发请求最少的渠道 */
  LEAST_BUSY = 'least-busy',
  /** 选延迟最低的渠道 */
  LATENCY_BASED = 'latency-based',
  /** 选费率最低的渠道 */
  COST_BASED = 'cost-based',
}

@Entity('channels')
export class Channel {
  @ApiProperty({ description: '渠道 ID' })
  @PrimaryGeneratedColumn()
  id: number;

  @ApiProperty({ description: '渠道名称' })
  @Column({ type: 'varchar', length: 100 })
  name: string;

  @ApiProperty({ description: '渠道类型 (openai, anthropic, deepseek, local 等)' })
  @Column({ type: 'varchar', length: 50 })
  type: string;

  @ApiProperty({ description: 'API Key' })
  @Column({ type: 'varchar', length: 500, nullable: true })
  key: string;

  @ApiProperty({ description: 'API 基础 URL', required: false })
  @Column({ type: 'varchar', length: 500, nullable: true })
  baseUrl: string;

  @ApiProperty({ description: '支持的模型列表 (逗号分隔)', required: false })
  @Column({ type: 'text', nullable: true })
  models: string;

  @ApiProperty({ description: '分组 (逗号分隔多组，默认 default)', required: false })
  @Column({ type: 'varchar', length: 128, default: 'default' })
  group: string;

  @ApiProperty({ description: '模型映射 (JSON, 如 {"gpt-4":"gpt-4o-mini"})', required: false })
  @Column({ type: 'text', nullable: true })
  modelMapping: string;

  @ApiProperty({ description: '额外配置 (JSON)', required: false })
  @Column({ type: 'text', nullable: true })
  config: string;

  @ApiProperty({ description: '权重 (0-100，用于同组多渠道负载均衡)', required: false })
  @Column({ type: 'int', default: 0 })
  weight: number;

  @ApiProperty({ description: '余额 (USD)', required: false })
  @Column({ type: 'real', default: 0 })
  balance: number;

  @ApiProperty({ description: '余额更新时间', required: false })
  @Column({ type: 'bigint', nullable: true })
  balanceUpdatedTime: number;

  @ApiProperty({ description: '已使用额度', required: false })
  @Column({ type: 'bigint', default: 0 })
  usedQuota: number;

  @ApiProperty({ description: '备注', required: false })
  @Column({ type: 'varchar', length: 500, nullable: true })
  remark: string;

  @ApiProperty({ description: '状态 (1=启用, 2=手动禁用, 3=自动禁用)' })
  @Column({ type: 'int', default: ChannelStatus.ENABLED })
  status: number;

  @ApiProperty({ description: '优先级 (越大越优先)' })
  @Column({ type: 'int', default: 0 })
  priority: number;

  @ApiProperty({ description: '响应时间 (ms)', required: false })
  @Column({ type: 'int', default: 0 })
  responseTime: number;

  @ApiProperty({ description: '路由策略', enum: RoutingStrategy, required: false })
  @Column({ type: 'varchar', length: 32, default: RoutingStrategy.WEIGHTED_RANDOM })
  routingStrategy: RoutingStrategy;

  @ApiProperty({ description: 'RPM 限制 (每分钟请求数，0=不限)', required: false })
  @Column({ type: 'int', default: 0 })
  rpmLimit: number;

  @ApiProperty({ description: 'TPM 限制 (每分钟 token 数，0=不限)', required: false })
  @Column({ type: 'int', default: 0 })
  tpmLimit: number;

  @ApiProperty({ description: '上次测试时间', required: false })
  @Column({ type: 'bigint', nullable: true })
  testTime: number;

  @ApiProperty({ description: '测试结果', required: false })
  @Column({ type: 'text', nullable: true })
  testResult: string;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
