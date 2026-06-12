import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn } from 'typeorm';
import { ApiProperty } from '@nestjs/swagger';

export enum InviteStatus {
  ACTIVE = 1,
  USED = 2,
  DISABLED = 3,
}

@Entity('invites')
export class Invite {
  @ApiProperty({ description: '邀请 ID' })
  @PrimaryGeneratedColumn()
  id: number;

  @ApiProperty({ description: '邀请码' })
  @Column({ type: 'varchar', length: 16, unique: true })
  code: string;

  @ApiProperty({ description: '创建者用户 ID' })
  @Column({ type: 'int' })
  creatorId: number;

  @ApiProperty({ description: '使用者用户 ID', required: false })
  @Column({ type: 'int', nullable: true })
  usedBy: number;

  @ApiProperty({ description: '奖励额度 (token 数)' })
  @Column({ type: 'bigint', default: 100000 })
  reward: number;

  @ApiProperty({ description: '被邀请人新手额度' })
  @Column({ type: 'bigint', default: 50000 })
  newUserReward: number;

  @ApiProperty({ description: '状态' })
  @Column({ type: 'int', default: InviteStatus.ACTIVE })
  status: number;

  @ApiProperty({ description: '使用时间', required: false })
  @Column({ type: 'datetime', nullable: true })
  usedAt: Date;

  @CreateDateColumn()
  createdAt: Date;
}
