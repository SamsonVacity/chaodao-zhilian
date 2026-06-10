import { Entity, PrimaryColumn, Column, Index } from 'typeorm';

/**
 * Ability 表 —— 渠道-模型-分组三维映射
 *
 * 当渠道创建/更新时自动维护此表。
 * 每个 (group, model, channelId) 三元组唯一。
 *
 * 用于代理时快速查询：给定 group + model → 随机取一个启用的渠道
 */
@Entity('abilities')
@Index(['group', 'model', 'enabled'])
@Index(['channelId'])
export class Ability {
  @PrimaryColumn({ type: 'varchar', length: 64 })
  group: string;

  @PrimaryColumn({ type: 'varchar', length: 200 })
  model: string;

  @PrimaryColumn({ type: 'int' })
  channelId: number;

  @Column({ type: 'boolean', default: true })
  enabled: boolean;

  @Column({ type: 'int', default: 0 })
  priority: number;
}
