/**
 * 服务实体
 *
 * 对应表：services
 * 说明：注册的微服务信息，用于服务发现和权限管理
 */
import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  Index,
} from 'typeorm';
import { ApiProperty } from '@nestjs/swagger';

@Entity('services')
export class Service {
  @ApiProperty({ description: '服务 ID' })
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @ApiProperty({ description: '服务标识名（唯一）' })
  @Column({ type: 'varchar', length: 100, unique: true })
  name: string;

  @ApiProperty({ description: '服务显示名' })
  @Column({ type: 'varchar', length: 200, nullable: true })
  displayName: string;

  @ApiProperty({ description: '服务描述' })
  @Column({ type: 'text', nullable: true })
  description: string;

  @ApiProperty({ description: '服务访问 URL' })
  @Column({ type: 'varchar', length: 500 })
  url: string;

  @ApiProperty({ description: '内网地址' })
  @Column({ type: 'varchar', length: 500, nullable: true })
  internalEndpoint: string;

  @ApiProperty({ description: '状态', enum: ['active', 'inactive', 'error', 'maintenance'] })
  @Column({ type: 'varchar', length: 20, default: 'inactive' })
  status: string;

  @ApiProperty({ description: '健康检查 URL' })
  @Column({ type: 'varchar', length: 500, nullable: true })
  healthCheckUrl: string;

  @ApiProperty({ description: '服务图标 URL' })
  @Column({ type: 'varchar', length: 500, nullable: true })
  iconUrl: string;

  @ApiProperty({ description: '排序权重' })
  @Column({ type: 'int', default: 0 })
  sortOrder: number;

  @ApiProperty({ description: '是否在星辰页面展示' })
  @Column({ type: 'boolean', default: false })
  showOnStar: boolean;

  @ApiProperty({ description: '星辰展示颜色' })
  @Column({ type: 'varchar', length: 50, nullable: true })
  starColor: string;

  @ApiProperty({ description: '星辰展示副色' })
  @Column({ type: 'varchar', length: 50, nullable: true })
  starColor2: string;

  @ApiProperty({ description: '星辰展示图标（emoji）' })
  @Column({ type: 'varchar', length: 20, nullable: true })
  starIcon: string;

  @ApiProperty({ description: '星辰展示副标题' })
  @Column({ type: 'varchar', length: 200, nullable: true })
  starSubtitle: string;

  @ApiProperty({ description: '最后一次健康检查时间' })
  @Column({ type: 'timestamp', nullable: true })
  lastHealthCheck: Date;

  @ApiProperty({ description: '创建时间' })
  @CreateDateColumn()
  createdAt: Date;

  @ApiProperty({ description: '更新时间' })
  @UpdateDateColumn()
  updatedAt: Date;
}
