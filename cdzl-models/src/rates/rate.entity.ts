import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, UpdateDateColumn } from 'typeorm';
import { ApiProperty } from '@nestjs/swagger';

@Entity('rates')
export class Rate {
  @ApiProperty({ description: '费率 ID' })
  @PrimaryGeneratedColumn()
  id: number;

  @ApiProperty({ description: '模型名称' })
  @Column({ type: 'varchar', length: 100, unique: true })
  model: string;

  @ApiProperty({ description: '输入费率 (每百万 token 价格，USD)' })
  @Column({ type: 'real', default: 0 })
  inputRate: number;

  @ApiProperty({ description: '输出费率 (每百万 token 价格，USD)' })
  @Column({ type: 'real', default: 0 })
  outputRate: number;

  @ApiProperty({ description: '阶梯定价规则 (JSON, 如 [{"threshold":1000000,"inputRate":2.0,"outputRate":8.0}])', required: false })
  @Column({ type: 'text', nullable: true })
  tieredPricing: string;

  @ApiProperty({ description: '渠道 ID (null=全局默认)', required: false })
  @Column({ type: 'int', nullable: true })
  channelId: number;

  @ApiProperty({ description: '分组 (null=所有分组)', required: false })
  @Column({ type: 'varchar', length: 64, nullable: true })
  group: string;

  @ApiProperty({ description: '启用状态' })
  @Column({ type: 'boolean', default: true })
  enabled: boolean;

  @ApiProperty({ description: '备注', required: false })
  @Column({ type: 'varchar', length: 200, nullable: true })
  remark: string;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
