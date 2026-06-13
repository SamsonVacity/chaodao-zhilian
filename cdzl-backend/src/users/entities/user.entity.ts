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

export enum UserRole {
  ADMIN = 'admin',           // 管理员 — 全部权限
  MAINTAINER = 'maintainer', // 维护者 — 指定星辰管理
  SENIOR = 'senior',          // 高级用户 — 全部星辰访问
  USER = 'user',              // 普通用户 — 指定星辰读写
  GUEST = 'guest',            // 访客 — 指定星辰只读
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
  @Column({ type: 'varchar', length: 255, unique: true })
  email: string;

  @Column({ type: 'varchar', length: 255, select: false })
  password: string;

  @ApiProperty({ description: '昵称' })
  @Column({ type: 'varchar', length: 100, nullable: true })
  nickname: string;

  @ApiProperty({ description: '头像 URL' })
  @Column({ type: 'varchar', length: 500, nullable: true })
  avatar: string;

  @ApiProperty({ description: '角色', enum: UserRole })
  @Column({
    type: 'varchar',
    length: 20,
    default: UserRole.USER,
  })
  role: UserRole;

  @ApiProperty({ description: '关联角色 ID (UUID)', required: false })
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