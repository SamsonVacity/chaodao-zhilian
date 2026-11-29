import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  DeleteDateColumn,
  Index,
  ManyToOne,
  JoinColumn,
} from 'typeorm';
import { ApiProperty } from '@nestjs/swagger';
import { Role } from '../../roles/entities/role.entity';

/**
 * @deprecated 使用 Role 实体代替 UserRole 枚举
 * 保留用于向后兼容，新代码请使用 user.roleRef
 */
export enum UserRole {
  ADMIN = 'admin',
  MAINTAINER = 'maintainer',
  SENIOR = 'senior',
  USER = 'user',
  GUEST = 'guest',
}

@Entity('users')
export class User {
  @ApiProperty({ description: '用户 ID' })
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @ApiProperty({ description: '用户名' })
  @Column({ type: 'varchar', length: 50, unique: true })
  username: string;

  @ApiProperty({ description: '邮箱' })
  @Column({ type: 'varchar', length: 255, unique: true, nullable: true })
  email: string;

  @Column({ type: 'varchar', length: 255, select: false })
  password: string;

  @ApiProperty({ description: '昵称' })
  @Column({ type: 'varchar', length: 100, nullable: true })
  nickname: string;

  @ApiProperty({ description: '头像 URL' })
  @Column({ type: 'varchar', length: 500, nullable: true })
  avatar: string;

  @ApiProperty({ description: '手机号' })
  @Column({ type: 'varchar', length: 20, nullable: true })
  phone: string;

  @ApiProperty({ description: '个人简介' })
  @Column({ type: 'text', nullable: true })
  bio: string;

  @ApiProperty({ description: '所在地' })
  @Column({ type: 'varchar', length: 100, nullable: true })
  location: string;

  @ApiProperty({ description: '个人网站' })
  @Column({ type: 'varchar', length: 500, nullable: true })
  website: string;

  /**
   * 角色名称（冗余字段，用于快速查询）
   * 实际权限从 roleRef.permissions 获取
   */
  @ApiProperty({ description: '角色名称' })
  @Column({ type: 'varchar', length: 50, default: 'user' })
  role: string;

  @ApiProperty({ description: '关联角色 ID (UUID)' })
  @Column({ type: 'uuid', nullable: true })
  roleId: string;

  @ManyToOne(() => Role, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'roleId' })
  roleRef: Role;

  @ApiProperty({ description: '是否激活' })
  @Column({ type: 'boolean', default: true })
  isActive: boolean;

  @ApiProperty({ description: '刷新令牌' })
  @Column({ type: 'varchar', length: 500, nullable: true, select: false })
  refreshToken: string;

  /**
   * 【两步验证 2026-11-29】
   * mfaSecret 存的是 AES-256-GCM 加密后的 Base32 密钥，
   * 与备用码、上次验证时间步一律 select:false，避免被普通查询带出去。
   */
  @Column({ type: 'varchar', length: 500, nullable: true, select: false })
  mfaSecret: string;

  @ApiProperty({ description: '是否开启两步验证' })
  @Column({ type: 'boolean', default: false })
  mfaEnabled: boolean;

  @Column({ type: 'text', nullable: true, select: false })
  mfaRecoveryCodes: string;

  @Column({ type: 'varchar', length: 20, nullable: true, select: false })
  mfaLastStep: string;

  @ApiProperty({ description: '最后登录时间' })
  @Column({ type: 'timestamp', nullable: true })
  lastLoginAt: Date;

  @ApiProperty({ description: '创建时间' })
  @CreateDateColumn()
  createdAt: Date;

  @ApiProperty({ description: '更新时间' })
  @UpdateDateColumn()
  updatedAt: Date;

  @ApiProperty({ description: '删除时间（软删除）' })
  @DeleteDateColumn()
  deletedAt: Date;
}