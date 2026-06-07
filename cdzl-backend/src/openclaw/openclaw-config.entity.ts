/**
 * OpenClaw 配置实体
 *
 * 对应表：openclaw_config
 * 说明：存储 OpenClaw Gateway 相关配置项
 */
import { Entity, PrimaryGeneratedColumn, Column, UpdateDateColumn } from 'typeorm';

@Entity('openclaw_config')
export class OpenclawConfig {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ type: 'varchar', length: 100, unique: true })
  key: string;

  @Column({ type: 'text' })
  value: string;

  @UpdateDateColumn()
  updatedAt: Date;
}
