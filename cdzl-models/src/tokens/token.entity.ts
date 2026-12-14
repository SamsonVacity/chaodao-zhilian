import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, UpdateDateColumn } from 'typeorm';
import { ApiProperty } from '@nestjs/swagger';

export enum TokenStatus {
  ENABLED = 1,
  DISABLED = 2,
  EXPIRED = 3,
  EXHAUSTED = 4,
}

export enum RoutingStrategy {
  /** 加权随机（按渠道权重分配） */
  WEIGHTED_RANDOM = 'weighted-random',
  /** 最少并发（避开拥堵渠道） */
  LEAST_BUSY = 'least-busy',
  /** 最低延迟（永远走最快渠道） */
  LATENCY_BASED = 'latency-based',
  /** 最低成本（走余额最高的渠道） */
  COST_BASED = 'cost-based',
  /** 智能自动（多维加权评分：并发+延迟+成功率+成本+权重，场景动态倍率） */
  AUTO = 'auto',
}

@Entity('tokens')
export class Token {
  @ApiProperty({ description: '令牌 ID' })
  @PrimaryGeneratedColumn()
  id: number;

  @ApiProperty({ description: '用户 ID (关联主系统用户)', required: false })
  @Column({ type: 'int', nullable: true })
  userId: number;

  @ApiProperty({ description: '令牌名称' })
  @Column({ type: 'varchar', length: 100 })
  name: string;

  @ApiProperty({ description: '令牌 Key' })
  @Column({ type: 'varchar', length: 200, unique: true })
  key: string;

  @ApiProperty({ description: '状态 (1=启用, 2=禁用, 3=过期, 4=用尽)' })
  @Column({ type: 'int', default: TokenStatus.ENABLED })
  status: number;

  @ApiProperty({ description: '无限额度' })
  @Column({ type: 'boolean', default: true })
  unlimitedQuota: boolean;

  @ApiProperty({ description: '剩余额度' })
  @Column({ type: 'bigint', default: 0 })
  remainQuota: number;

  @ApiProperty({ description: '已使用额度' })
  @Column({ type: 'bigint', default: 0 })
  usedQuota: number;

  @ApiProperty({ description: '每日配额 (0=不限制)' })
  @Column({ type: 'bigint', default: 0 })
  dailyQuota: number;

  @ApiProperty({ description: '每月配额 (0=不限制)' })
  @Column({ type: 'bigint', default: 0 })
  monthlyQuota: number;

  @ApiProperty({ description: '今日已用额度' })
  @Column({ type: 'bigint', default: 0 })
  dailyUsed: number;

  @ApiProperty({ description: '本月已用额度' })
  @Column({ type: 'bigint', default: 0 })
  monthlyUsed: number;

  @ApiProperty({ description: '上次每日重置时间', required: false })
  @Column({ type: 'date', nullable: true })
  lastDailyReset: string;

  @ApiProperty({ description: '上次每月重置月份 (YYYY-MM)', required: false })
  @Column({ type: 'varchar', length: 7, nullable: true })
  lastMonthlyReset: string;

  @ApiProperty({ description: '允许的模型列表 (逗号分隔，空=全部允许)', required: false })
  @Column({ type: 'text', nullable: true })
  models: string;

  @ApiProperty({ description: '对外暴露的模型名称 (API 调用方使用的 model 参数，如 cdzl-v1)', required: false })
  @Column({ type: 'varchar', length: 100, nullable: true })
  modelName: string;

  @ApiProperty({ description: '关联用户 ID (UUID，来自 cdzl-backend)', required: false })
  @Column({ type: 'varchar', length: 64, nullable: true })
  linkedUserId: string;

  @ApiProperty({ description: '关联用户角色', required: false })
  @Column({ type: 'varchar', length: 32, nullable: true })
  linkedUserRole: string;

  @ApiProperty({ description: 'IP 白名单 (逗号分隔子网，空=不限制)', required: false })
  @Column({ type: 'varchar', length: 500, nullable: true })
  subnet: string;

  // 【2026-12-14】前端弹窗一直有「备注」输入框，但实体/DTO 都没这个字段，
  // 加上 whitelist:true，提交后会被静默剔除 —— 填了等于没填。这里补上真实存储。
  @ApiProperty({ description: '备注（用途说明，选填）', required: false })
  @Column({ type: 'varchar', length: 200, nullable: true })
  remark: string;

  @ApiProperty({ description: '过期时间 (时间戳，-1=永不过期)', required: false })
  @Column({ type: 'bigint', default: -1 })
  expiredTime: number;

  @ApiProperty({ description: '额度上限 (0=不限制)', required: false })
  @Column({ type: 'bigint', default: 0 })
  maxQuota: number;

  @ApiProperty({ description: '每分钟请求限制 (0=不限制)', required: false })
  @Column({ type: 'int', default: 0 })
  rpmLimit: number;

  @ApiProperty({ description: '每分钟 Token 限制 (0=不限制)', required: false })
  @Column({ type: 'int', default: 0 })
  tpmLimit: number;

  @ApiProperty({ description: '路由策略', enum: RoutingStrategy })
  @Column({ type: 'varchar', length: 32, default: RoutingStrategy.WEIGHTED_RANDOM })
  routingStrategy: RoutingStrategy;

  @ApiProperty({ description: '大请求 Token 阈值 (超过此值触发 cost-based 偏重，默认 2000)', required: false })
  @Column({ type: 'int', default: 2000 })
  largeRequestTokenThreshold: number;

  @ApiProperty({ description: '负载阈值 (超过此值触发 least-busy 偏重，默认 0.5)', required: false })
  @Column({ type: 'real', default: 0.5 })
  loadThreshold: number;

  @ApiProperty({ description: '最后使用时间', required: false })
  @Column({ nullable: true })
  lastUsedAt: Date;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
