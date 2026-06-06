/**
 * 操作审计日志实体
 *
 * 对应表：audit_logs
 * 说明：记录所有管理操作，用于安全审计和问题追溯
 */
import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, ManyToOne, JoinColumn } from 'typeorm';
import { User } from '../../users/entities/user.entity';

@Entity('audit_logs')
export class AuditLog {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  /** 操作人 UUID（可为空，用户删除后保留日志） */
  @Column({ type: 'uuid', nullable: true })
  userId: string;

  @ManyToOne(() => User, { onDelete: 'SET NULL' })
  @JoinColumn({ name: 'userId' })
  user: User;

  /** 操作类型（如 create、update、delete、login） */
  @Column({ type: 'varchar', length: 50 })
  action: string;

  /** 操作资源（如 user、role、service） */
  @Column({ type: 'varchar', length: 100 })
  resource: string;

  /** 操作资源 ID */
  @Column({ type: 'varchar', length: 100, nullable: true })
  resourceId: string;

  /** 操作详情（JSON 格式存储变更内容） */
  @Column({ type: 'json', nullable: true })
  details: any;

  /** 操作人 IP 地址 */
  @Column({ type: 'varchar', length: 45, nullable: true })
  ip: string;

  /** 操作人浏览器 UA */
  @Column({ type: 'varchar', length: 500, nullable: true })
  userAgent: string;

  /** 操作来源：web / feishu / api */
  @Column({ type: 'varchar', length: 20, nullable: true, default: 'web' })
  source: string;

  @CreateDateColumn()
  createdAt: Date;
}
