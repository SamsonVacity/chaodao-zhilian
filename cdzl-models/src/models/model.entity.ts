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

  @ApiProperty({ description: '模型类型 (chat/embedding/image/audio/video)' })
  @Column({ type: 'varchar', length: 50 })
  type: string;

  @ApiProperty({ description: '提供商', required: false })
  @Column({ type: 'varchar', length: 100, nullable: true })
  provider: string;

  @ApiProperty({ description: '输入价格 (每 1M tokens)', required: false })
  @Column({ type: 'real', nullable: true })
  priceInput: number;

  @ApiProperty({ description: '输出价格 (每 1M tokens)', required: false })
  @Column({ type: 'real', nullable: true })
  priceOutput: number;

  @ApiProperty({ description: '最大上下文长度', required: false })
  @Column({ type: 'int', nullable: true })
  maxContext: number;

  @ApiProperty({ description: '模型描述', required: false })
  @Column({ type: 'text', nullable: true })
  description: string;

  @ApiProperty({ description: '能力标签(JSON数组，如 ["function_calling","vision"])', required: false })
  @Column({ type: 'text', nullable: true })
  features: string;

  @ApiProperty({ description: '是否启用' })
  @Column({ type: 'int', default: 1 })
  status: number;

  @CreateDateColumn()
  createdAt: Date;
}
