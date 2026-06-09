import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, UpdateDateColumn } from 'typeorm';
import { ApiProperty } from '@nestjs/swagger';

@Entity('channels')
export class Channel {
  @ApiProperty({ description: '渠道 ID' })
  @PrimaryGeneratedColumn()
  id: number;

  @ApiProperty({ description: '渠道名称' })
  @Column({ type: 'varchar', length: 100 })
  name: string;

  @ApiProperty({ description: '渠道类型 (openai, anthropic, local 等)' })
  @Column({ type: 'varchar', length: 50 })
  type: string;

  @ApiProperty({ description: 'API Key' })
  @Column({ type: 'varchar', length: 500, nullable: true })
  key: string;

  @ApiProperty({ description: 'API 基础 URL', required: false })
  @Column({ type: 'varchar', length: 500, nullable: true })
  baseUrl: string;

  @ApiProperty({ description: '支持的模型列表 (JSON 数组)', required: false })
  @Column({ type: 'text', nullable: true })
  models: string;

  @ApiProperty({ description: '备注', required: false })
  @Column({ type: 'varchar', length: 500, nullable: true })
  remark: string;

  @ApiProperty({ description: '状态 (0=禁用, 1=启用)' })
  @Column({ type: 'int', default: 1 })
  status: number;

  @ApiProperty({ description: '优先级 (越小越优先)' })
  @Column({ type: 'int', default: 0 })
  priority: number;

  @ApiProperty({ description: '测试结果', required: false })
  @Column({ type: 'text', nullable: true })
  testResult: string;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
