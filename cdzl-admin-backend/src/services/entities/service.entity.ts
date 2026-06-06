/**
 * 服务实体
 *
 * 对应表：services
 * 说明：注册的微服务信息，用于服务发现和权限管理
 */
import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, UpdateDateColumn } from 'typeorm';

@Entity('services')
export class Service {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  /** 服务标识名（唯一） */
  @Column({ type: 'varchar', length: 100, unique: true })
  name: string;

  /** 服务显示名 */
  @Column({ type: 'varchar', length: 200, nullable: true })
  displayName: string;

  @Column({ type: 'text', nullable: true })
  description: string;

  /** 服务访问 URL */
  @Column({ type: 'varchar', length: 500 })
  url: string;

  /** 内网地址 */
  @Column({ type: 'varchar', length: 500, nullable: true })
  internalEndpoint: string;

  /** 服务状态：active/inactive/error/maintenance */
  @Column({ type: 'varchar', length: 20, default: 'inactive' })
  status: string;

  /** 健康检查 URL */
  @Column({ type: 'varchar', length: 500, nullable: true })
  healthCheckUrl: string;

  /** 服务图标 URL */
  @Column({ type: 'varchar', length: 500, nullable: true })
  iconUrl: string;

  /** 排序权重 */
  @Column({ type: 'int', default: 0 })
  sortOrder: number;

  /** 是否在星辰页面展示 */
  @Column({ type: 'boolean', default: false })
  showOnStar: boolean;

  /** 星辰展示颜色 */
  @Column({ type: 'varchar', length: 50, nullable: true })
  starColor: string;

  /** 星辰展示副色 */
  @Column({ type: 'varchar', length: 50, nullable: true })
  starColor2: string;

  /** 星辰展示图标（emoji） */
  @Column({ type: 'varchar', length: 20, nullable: true })
  starIcon: string;

  /** 星辰展示副标题 */
  @Column({ type: 'varchar', length: 200, nullable: true })
  starSubtitle: string;

  /** 最后一次健康检查时间 */
  @Column({ type: 'timestamp', nullable: true })
  lastHealthCheck: Date;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
