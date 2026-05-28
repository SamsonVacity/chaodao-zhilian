/**
 * 角色实体
 *
 * 对应表：roles
 * 说明：定义系统角色及其权限列表
 */
import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, UpdateDateColumn } from 'typeorm';

@Entity('roles')
export class Role {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  /** 角色标识（如 admin、editor） */
  @Column({ type: 'varchar', length: 50, unique: true })
  name: string;

  /** 角色显示名（如 管理员、编辑者） */
  @Column({ type: 'varchar', length: 100 })
  displayName: string;

  @Column({ type: 'text', nullable: true })
  description: string;

  /** 权限列表（JSON 数组存储） */
  @Column({ type: 'json', default: () => "'[]'" })
  permissions: string[];

  /** 排序权重（值越小越靠前） */
  @Column({ type: 'int', default: 0 })
  sortOrder: number;

  /** 是否启用 */
  @Column({ type: 'boolean', default: true })
  isActive: boolean;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
