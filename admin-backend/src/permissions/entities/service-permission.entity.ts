/**
 * 服务权限实体
 *
 * 对应表：service_permissions
 * 说明：记录用户对各服务的访问权限级别
 */
import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, UpdateDateColumn, ManyToOne, JoinColumn } from 'typeorm';
import { User } from '../../users/entities/user.entity';
import { Service } from '../../services/entities/service.entity';

/** 权限级别枚举 */
export enum PermissionLevel {
  READ = 'read',    // 只读
  WRITE = 'write',  // 读写
  ADMIN = 'admin',  // 管理
}

@Entity('service_permissions')
export class ServicePermission {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  /** 用户 UUID */
  @Column({ type: 'uuid' })
  userId: string;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'userId' })
  user: User;

  /** 服务 UUID */
  @Column({ type: 'uuid' })
  serviceId: string;

  @ManyToOne(() => Service, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'serviceId' })
  service: Service;

  /** 权限级别 */
  @Column({ type: 'varchar', length: 20, default: PermissionLevel.READ })
  level: PermissionLevel;

  /** 授权人 UUID */
  @Column({ type: 'uuid', nullable: true })
  grantedBy: string;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
