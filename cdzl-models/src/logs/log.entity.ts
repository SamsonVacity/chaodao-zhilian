import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, Index } from 'typeorm';
import { ApiProperty } from '@nestjs/swagger';

@Entity('logs')
@Index(['type', 'createdAt'])
@Index(['model', 'createdAt'])
@Index(['tokenId', 'createdAt'])
@Index(['tag', 'createdAt'])
export class Log {
  @ApiProperty({ description: '日志 ID' })
  @PrimaryGeneratedColumn()
  id: number;

  @ApiProperty({ description: '令牌 ID', required: false })
  @Column({ type: 'int', nullable: true })
  tokenId: number;

  @ApiProperty({ description: '令牌名称', required: false })
  @Column({ type: 'varchar', length: 100, nullable: true })
  tokenName: string;

  @ApiProperty({ description: '模型名称' })
  @Column({ type: 'varchar', length: 200, nullable: true })
  model: string;

  @ApiProperty({ description: '日志类型 (chat/embedding/image/audio/video/completion)' })
  @Column({ type: 'varchar', length: 50 })
  type: string;

  @ApiProperty({ description: '输入 token 数' })
  @Column({ type: 'int', default: 0 })
  promptTokens: number;

  @ApiProperty({ description: '输出 token 数' })
  @Column({ type: 'int', default: 0 })
  completionTokens: number;

  @ApiProperty({ description: '总 token 数' })
  @Column({ type: 'int', default: 0 })
  totalTokens: number;

  @ApiProperty({ description: '图片张数（type=image 时有效）', required: false })
  @Column({ type: 'int', default: 0 })
  imageCount: number;

  @ApiProperty({ description: '费用 (USD)' })
  @Column({ type: 'real', default: 0 })
  cost: number;

  @ApiProperty({ description: '耗时 (ms)' })
  @Column({ type: 'int', nullable: true })
  latencyMs: number;

  @ApiProperty({ description: '状态码' })
  @Column({ type: 'int', nullable: true })
  statusCode: number;

  @ApiProperty({ description: '是否成功' })
  @Column({ type: 'boolean', default: true })
  success: boolean;

  @ApiProperty({ description: '错误信息', required: false })
  @Column({ type: 'text', nullable: true })
  errorMessage: string;

  @ApiProperty({ description: '用户 IP', required: false })
  @Column({ type: 'varchar', length: 50, nullable: true })
  userIp: string;

  @ApiProperty({
    description: '来源标签（调用方在请求头 X-CDZL-Tag 里给的「哪个应用/项目/阶段」），用于按项目归账',
    required: false,
  })
  @Column({ type: 'varchar', length: 120, nullable: true })
  tag: string;

  @CreateDateColumn()
  createdAt: Date;
}
