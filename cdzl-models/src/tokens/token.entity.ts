import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, UpdateDateColumn } from 'typeorm';
import { ApiProperty } from '@nestjs/swagger';

@Entity('tokens')
export class Token {
  @ApiProperty({ description: '令牌 ID' })
  @PrimaryGeneratedColumn()
  id: number;

  @ApiProperty({ description: '令牌名称' })
  @Column({ type: 'varchar', length: 100 })
  name: string;

  @ApiProperty({ description: '令牌 Key' })
  @Column({ type: 'varchar', length: 200, unique: true })
  key: string;

  @ApiProperty({ description: '状态 (0=禁用, 1=启用)' })
  @Column({ type: 'int', default: 1 })
  status: number;

  @ApiProperty({ description: '配额 (-1=无限)' })
  @Column({ type: 'int', default: -1 })
  quota: number;

  @ApiProperty({ description: '已使用配额' })
  @Column({ type: 'int', default: 0 })
  usedQuota: number;

  @ApiProperty({ description: '过期时间', required: false })
  @Column({ type: 'datetime', nullable: true })
  expiresAt: Date;

  @ApiProperty({ description: '最后使用时间', required: false })
  @Column({ type: 'datetime', nullable: true })
  lastUsedAt: Date;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
