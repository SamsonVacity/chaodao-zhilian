import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  Index,
} from 'typeorm';
import { ApiProperty } from '@nestjs/swagger';

@Entity('invite_codes')
export class InviteCode {
  @ApiProperty({ description: '邀请码 ID' })
  @PrimaryGeneratedColumn()
  id: number;

  @ApiProperty({ description: '邀请码' })
  @Column({ type: 'varchar', length: 32, unique: true })
  @Index()
  code: string;

  @ApiProperty({ description: '创建者 ID' })
  @Column({ type: 'varchar', length: 64, nullable: true })
  createdBy: string;

  @ApiProperty({ description: '最大使用次数 (0=不限制)' })
  @Column({ type: 'int', default: 1 })
  maxUses: number;

  @ApiProperty({ description: '已使用次数' })
  @Column({ type: 'int', default: 0 })
  usedCount: number;

  @ApiProperty({ description: '是否启用' })
  @Column({ type: 'boolean', default: true })
  isActive: boolean;

  @ApiProperty({ description: '备注' })
  @Column({ type: 'varchar', length: 200, nullable: true })
  remark: string;

  @ApiProperty({ description: '过期时间 (null=永不过期)' })
  @Column({ type: 'timestamp', nullable: true })
  expiresAt: Date;

  @ApiProperty({ description: '最后使用时间' })
  @Column({ type: 'timestamp', nullable: true })
  lastUsedAt: Date;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
