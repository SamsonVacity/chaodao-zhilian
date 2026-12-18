import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  Index,
} from 'typeorm';
import { ApiProperty } from '@nestjs/swagger';

/**
 * 表情模板白名单。
 * 数据来自 cdzl-meme sidecar，但只保留启用的模板给前端展示。
 */
@Entity('meme_templates')
export class MemeTemplate {
  @ApiProperty({ description: '模板 ID' })
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @ApiProperty({ description: 'sidecar 中的模板 key' })
  @Column({ type: 'varchar', length: 100, unique: true })
  @Index()
  templateKey: string;

  @ApiProperty({ description: '展示名称' })
  @Column({ type: 'varchar', length: 200 })
  name: string;

  @ApiProperty({ description: '模板类型：static / gif' })
  @Column({ type: 'varchar', length: 20, default: 'static' })
  type: string;

  @ApiProperty({ description: 'sidecar 原始信息（JSON 字符串）' })
  @Column({ type: 'text', nullable: true })
  infoJson: string;

  @ApiProperty({ description: '是否启用' })
  @Column({ type: 'boolean', default: true })
  enabled: boolean;

  @ApiProperty({ description: '展示顺序' })
  @Column({ type: 'int', default: 0 })
  sortOrder: number;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
