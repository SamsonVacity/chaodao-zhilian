/**
 * 用户实体
 *
 * 对应表：users
 * 说明：管理后台的用户信息，支持多角色
 */
import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, UpdateDateColumn, DeleteDateColumn } from 'typeorm';

/** 用户角色枚举 */
export enum UserRole {
  ADMIN = 'admin',         // 管理员
  MAINTAINER = 'maintainer', // 维护者
  SENIOR = 'senior',       // 高级用户
  USER = 'user',           // 普通用户
  GUEST = 'guest',         // 访客
}

@Entity('users')
export class User {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'varchar', length: 50, unique: true })
  username: string;

  @Column({ type: 'varchar', length: 255, unique: true })
  email: string;

  /** 密码（bcrypt 加密存储，查询时默认不返回） */
  @Column({ type: 'varchar', length: 255, select: false })
  password: string;

  @Column({ type: 'varchar', length: 100, nullable: true })
  nickname: string;

  @Column({ type: 'varchar', length: 500, nullable: true })
  avatar: string;

  /** 用户角色，决定权限范围 */
  @Column({ type: 'varchar', length: 20, default: UserRole.USER })
  role: UserRole;

  /** 是否启用（禁用后无法登录） */
  @Column({ type: 'boolean', default: true })
  isActive: boolean;

  /** 刷新令牌（查询时默认不返回） */
  @Column({ type: 'varchar', length: 500, nullable: true, select: false })
  refreshToken: string;

  /** 最后登录时间 */
  @Column({ type: 'timestamp', nullable: true })
  lastLoginAt: Date;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;

  /** 软删除时间（非空表示已删除） */
  @DeleteDateColumn()
  deletedAt: Date;
}
