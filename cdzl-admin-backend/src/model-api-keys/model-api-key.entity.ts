import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, UpdateDateColumn } from 'typeorm';
import { ApiProperty } from '@nestjs/swagger';

@Entity('model_api_keys')
export class ModelApiKey {
  @ApiProperty({ description: 'ID' })
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @ApiProperty({ description: '模型供应商名称', examples: ['mimo', 'deepseek', 'openai', 'minimax', 'volcengine'] })
  @Column({ type: 'varchar', length: 50 })
  providerName: string;

  @ApiProperty({ description: 'API Key（加密存储）' })
  @Column({ type: 'text', select: false })
  apiKey: string;

  @ApiProperty({ description: 'API Base URL' })
  @Column({ type: 'varchar', length: 500, default: '' })
  baseUrl: string;

  @ApiProperty({ description: '模型名称（可选，区分同一 provider 不同模型）' })
  @Column({ type: 'varchar', length: 100, nullable: true })
  modelName: string;

  @ApiProperty({ description: '最后验证时间' })
  @Column({ type: 'timestamp', nullable: true })
  lastVerifiedAt: Date;

  @ApiProperty({ description: '验证状态', enum: ['pending', 'valid', 'invalid', 'error'] })
  @Column({ type: 'varchar', length: 20, default: 'pending' })
  verificationStatus: string;

  @ApiProperty({ description: '是否启用' })
  @Column({ type: 'boolean', default: true })
  isActive: boolean;

  @ApiProperty({ description: '过期时间' })
  @Column({ type: 'timestamp', nullable: true })
  expiresAt: Date;

  @ApiProperty({ description: '备注' })
  @Column({ type: 'varchar', length: 500, default: '' })
  remark: string;

  @ApiProperty({ description: '优先级（同 provider 多 Key 时，数字越小优先级越高）' })
  @Column({ type: 'int', default: 0 })
  priority: number;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
