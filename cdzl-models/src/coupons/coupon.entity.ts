import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, UpdateDateColumn } from 'typeorm';
import { ApiProperty } from '@nestjs/swagger';

export enum CouponStatus {
  ACTIVE = 1,
  USED = 2,
  EXPIRED = 3,
  DISABLED = 4,
}

export enum CouponType {
  AMOUNT = 'amount',   // 固定金额
  PERCENT = 'percent', // 百分比折扣
}

@Entity('coupons')
export class Coupon {
  @ApiProperty({ description: '优惠券 ID' })
  @PrimaryGeneratedColumn()
  id: number;

  @ApiProperty({ description: '优惠券码' })
  @Column({ type: 'varchar', length: 32, unique: true })
  code: string;

  @ApiProperty({ description: '类型 (amount=固定金额, percent=百分比)' })
  @Column({ type: 'varchar', length: 16, default: CouponType.AMOUNT })
  type: string;

  @ApiProperty({ description: '面值（amount 类型为金额，percent 类型为百分比 1-100）' })
  @Column({ type: 'real', default: 0 })
  value: number;

  @ApiProperty({ description: '已使用次数' })
  @Column({ type: 'int', default: 0 })
  usedCount: number;

  @ApiProperty({ description: '最大使用次数 (0=不限制)' })
  @Column({ type: 'int', default: 1 })
  maxUse: number;

  @ApiProperty({ description: '过期时间 (时间戳，-1=永不过期)' })
  @Column({ type: 'bigint', default: -1 })
  expiredTime: number;

  @ApiProperty({ description: '状态' })
  @Column({ type: 'int', default: CouponStatus.ACTIVE })
  status: number;

  @ApiProperty({ description: '备注', required: false })
  @Column({ type: 'varchar', length: 200, nullable: true })
  remark: string;

  @ApiProperty({ description: '创建者 ID', required: false })
  @Column({ type: 'int', nullable: true })
  createdBy: number;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
