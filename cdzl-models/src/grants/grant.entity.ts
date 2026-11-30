import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, UpdateDateColumn, Index } from 'typeorm';
import { ApiProperty } from '@nestjs/swagger';

/**
 * 令牌授权记录
 *
 * 记录「某个令牌授权给了某个应用服务」这条关系，以及下发的执行结果。
 * 令牌与目标应用是多对多：一个令牌可以授权给多个应用，
 * 一个应用也可以被多个令牌授权（后者会覆盖前者的配置）。
 */
@Entity('token_grants')
@Index(['tokenId'])
@Index(['targetKey'])
export class TokenGrant {
  @ApiProperty({ description: '授权 ID' })
  @PrimaryGeneratedColumn()
  id: number;

  @ApiProperty({ description: '令牌 ID' })
  @Column({ type: 'int' })
  tokenId: number;

  @ApiProperty({ description: '令牌名称（冗余，便于列表直接展示）' })
  @Column({ type: 'varchar', length: 100, nullable: true })
  tokenName: string;

  @ApiProperty({ description: '目标应用标识（如 drama-workshop）' })
  @Column({ type: 'varchar', length: 64 })
  targetKey: string;

  @ApiProperty({ description: '目标应用显示名' })
  @Column({ type: 'varchar', length: 100, nullable: true })
  targetLabel: string;

  @ApiProperty({ description: '下发的模型名' })
  @Column({ type: 'varchar', length: 200, nullable: true })
  model: string;

  @ApiProperty({ description: '下发的接入地址' })
  @Column({ type: 'varchar', length: 500, nullable: true })
  baseUrl: string;

  @ApiProperty({ description: '授权状态: active=生效中, revoked=已撤销, failed=下发失败' })
  @Column({ type: 'varchar', length: 20, default: 'active' })
  status: string;

  @ApiProperty({ description: '授权人 UUID', required: false })
  @Column({ type: 'varchar', length: 64, nullable: true })
  grantedBy: string;

  @ApiProperty({ description: '授权人名称', required: false })
  @Column({ type: 'varchar', length: 100, nullable: true })
  grantedByName: string;

  @ApiProperty({ description: '下发结果说明', required: false })
  @Column({ type: 'text', nullable: true })
  message: string;

  @ApiProperty({ description: '撤销时间', required: false })
  @Column({ type: 'timestamp', nullable: true })
  revokedAt: Date;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
