import { Entity, PrimaryColumn, Column, UpdateDateColumn } from 'typeorm';
import { ApiProperty } from '@nestjs/swagger';

/**
 * 提供商显示名称覆盖表：按 Base URL 给「提供商」起一个可读名称。
 * 未命中本表时按主机名/厂商映射推导默认展示名。
 */
@Entity('provider_labels')
export class ProviderLabel {
  @ApiProperty({ description: '提供商 Base URL（分组键）' })
  @PrimaryColumn({ type: 'varchar', length: 500 })
  baseUrl: string;

  @ApiProperty({ description: '自定义显示名称' })
  @Column({ type: 'varchar', length: 60 })
  label: string;

  @UpdateDateColumn()
  updatedAt: Date;
}
