import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, UpdateDateColumn, ManyToOne, JoinColumn, Index } from 'typeorm';
import { ApiProperty } from '@nestjs/swagger';
import { User } from '../users/entities/user.entity';

@Entity('api_keys')
export class ApiKey {
  @ApiProperty({ description: '密钥 ID' })
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @ApiProperty({ description: '所属用户 ID' })
  @Column({ type: 'uuid' })
  @Index()
  userId: string;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  user: User;

  @ApiProperty({ description: '密钥名称' })
  @Column({ type: 'varchar', length: 100 })
  keyName: string;

  @ApiProperty({ description: '密钥前缀（用于展示）' })
  @Column({ type: 'varchar', length: 20 })
  keyPrefix: string;

  @Index({ unique: true })
  @Column({ type: 'varchar', length: 255, unique: true, select: false })
  keyHash: string;

  @ApiProperty({ description: '权限范围' })
  @Column({ type: 'varchar', length: 500, default: 'read' })
  scopes: string;

  @ApiProperty({ description: '每分钟请求限制' })
  @Column({ type: 'int', default: 100 })
  rateLimit: number;

  @Column({ type: 'timestamp', nullable: true })
  expiresAt: Date;

  @Column({ type: 'timestamp', nullable: true })
  lastUsedAt: Date;

  @ApiProperty({ description: '是否激活' })
  @Column({ type: 'boolean', default: true })
  isActive: boolean;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
