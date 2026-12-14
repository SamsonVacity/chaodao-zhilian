import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, UpdateDateColumn, Index } from 'typeorm';
import { ApiProperty } from '@nestjs/swagger';

export enum CustomModelStatus {
  ENABLED = 1,
  DISABLED = 0,
}

/**
 * 自定义模型实体
 * 用于手动添加/编辑模型，优先级高于自动同步的模型
 *
 * 路由白名单：rebuildAbilities 只会为「本表中 status=1 的 name」生成 ability，
 * 因此这里的 name 是全平台模型名的唯一权威来源（见 MODEL_WHITELIST_MODE）。
 */
@Entity('custom_models')
@Index('idx_custom_models_name', ['name'], { unique: true })
export class CustomModel {
  @ApiProperty({ description: '模型 ID' })
  @PrimaryGeneratedColumn()
  id: number;

  @ApiProperty({ description: '模型名称 (唯一标识)' })
  @Column({ type: 'varchar', length: 100 })
  name: string;

  @ApiProperty({ description: 'Base URL (模型接口地址)' })
  @Column({ type: 'varchar', length: 500, nullable: true })
  baseUrl: string;

  @ApiProperty({ description: '模型类型: chat/image/audio/video/embedding/multimodal' })
  @Column({ type: 'varchar', length: 20, default: 'chat' })
  type: string;

  @ApiProperty({ description: '渠道类型 (openai/anthropic/local)' })
  @Column({ type: 'varchar', length: 50, default: 'openai' })
  channelType: string;

  @ApiProperty({ description: '缓存命中价格 ($/1M tokens)', required: false })
  @Column({ type: 'decimal', precision: 10, scale: 4, default: 0 })
  cacheHitPrice: number;

  @ApiProperty({ description: '缓存未命中价格 ($/1M tokens)', required: false })
  @Column({ type: 'decimal', precision: 10, scale: 4, default: 0 })
  cacheMissPrice: number;

  @ApiProperty({ description: '输出价格 ($/1M tokens)', required: false })
  @Column({ type: 'decimal', precision: 10, scale: 4, default: 0 })
  outputPrice: number;

  @ApiProperty({ description: '货币类型 (USD/CNY)', required: false })
  @Column({ type: 'varchar', length: 10, default: 'USD' })
  currency: string;

  @ApiProperty({ description: '图片单价（每张，计费货币）', required: false })
  @Column({ type: 'decimal', precision: 10, scale: 4, default: 0 })
  imagePrice: number;

  @ApiProperty({ description: '每张图片消耗的令牌额度（0=不扣）', required: false })
  @Column({ type: 'int', default: 0 })
  imageQuota: number;

  @ApiProperty({ description: '上下文窗口 (tokens)', required: false })
  @Column({ type: 'int', default: 0 })
  contextWindow: number;

  @ApiProperty({ description: '最大输出 (tokens)', required: false })
  @Column({ type: 'int', default: 0 })
  maxOutput: number;

  @ApiProperty({ description: '是否支持函数调用', required: false })
  @Column({ type: 'boolean', default: false })
  supportFunction: boolean;

  @ApiProperty({ description: '是否支持流式输出', required: false })
  @Column({ type: 'boolean', default: true })
  supportStream: boolean;

  @ApiProperty({ description: '支持的模型名称列表 (JSON 数组)', required: false })
  @Column({ type: 'jsonb', nullable: true, default: () => "'[]'" })
  supportedModels: string[];

  @ApiProperty({ description: '模型独立配置 (JSON 数组)', required: false })
  @Column({ type: 'jsonb', nullable: true, default: () => "'[]'" })
  modelConfigs: any[];

  @ApiProperty({ description: '模型描述', required: false })
  @Column({ type: 'text', nullable: true })
  description: string;

  @ApiProperty({ description: '状态 (1=启用, 0=禁用)' })
  @Column({ type: 'int', default: CustomModelStatus.ENABLED })
  status: number;

  @ApiProperty({ description: '是否为自定义模型 (true=手动添加)' })
  @Column({ type: 'boolean', default: true })
  isCustom: boolean;

  @ApiProperty({ description: '排序权重 (越大越靠前)' })
  @Column({ type: 'int', default: 0 })
  sortOrder: number;

  @ApiProperty({ description: '备注', required: false })
  @Column({ type: 'text', nullable: true })
  remark: string;

  /**
   * 数据来源：manual(手动/内部模型，同步永不覆盖) | openrouter | litellm
   */
  @ApiProperty({ description: '数据来源: manual/openrouter/litellm', required: false })
  @Column({ type: 'varchar', length: 20, default: 'manual' })
  source: string;

  @ApiProperty({ description: '最近一次外部目录同步时间', required: false })
  @Column({ type: 'timestamp', nullable: true })
  syncedAt: Date;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
