import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, UpdateDateColumn } from 'typeorm';
import { ApiProperty } from '@nestjs/swagger';

export enum TokenStatus {
  ENABLED = 1,
  DISABLED = 2,
  EXPIRED = 3,
  EXHAUSTED = 4,
}

@Entity('tokens')
export class Token {
  @ApiProperty({ description: '令牌 ID' })
  @PrimaryGeneratedColumn()
  id: number;

  @ApiProperty({ description: '用户 ID (关联主系统用户)', required: false })
  @Column({ type: 'int', nullable: true })
  userId: number;

  @ApiProperty({ description: '令牌名称' })
  @Column({ type: 'varchar', length: 100 })
  name: string;

  @ApiProperty({ description: '令牌 Key' })
  @Column({ type: 'varchar', length: 200, unique: true })
  key: string;

  @ApiProperty({ description: '状态 (1=启用, 2=禁用, 3=过期, 4=用尽)' })
  @Column({ type: 'int', default: TokenStatus.ENABLED })
  status: number;

  @ApiProperty({ description: '无限额度' })
  @Column({ type: 'boolean', default: true })
  unlimitedQuota: boolean;

  @ApiProperty({ description: '剩余额度' })
  @Column({ type: 'bigint', default: 0 })
  remainQuota: number;

  @ApiProperty({ description: '已使用额度' })
  @Column({ type: 'bigint', default: 0 })
  usedQuota: number;

  @ApiProperty({ description: '允许的模型列表 (逗号分隔，空=全部允许)', required: false })
  @Column({ type: 'text', nullable: true })
  models: string;

  @ApiProperty({ description: 'IP 白名单 (逗号分隔子网，空=不限制)', required: false })
  @Column({ type: 'varchar', length: 500, nullable: true })
  subnet: string;

  @ApiProperty({ description: '过期时间 (时间戳，-1=永不过期)', required: false })
  @Column({ type: 'bigint', default: -1 })
  expiredTime: number;

  @ApiProperty({ description: '最后使用时间', required: false })
  @Column({ type: 'datetime', nullable: true })
  lastUsedAt: Date;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
