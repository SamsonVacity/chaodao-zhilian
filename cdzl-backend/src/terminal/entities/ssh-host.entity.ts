import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, UpdateDateColumn } from 'typeorm';
import { ApiProperty } from '@nestjs/swagger';

@Entity('ssh_hosts')
export class SshHost {
  @ApiProperty({ description: '主机 ID' })
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @ApiProperty({ description: '主机名称' })
  @Column({ type: 'varchar', length: 100 })
  name: string;

  @ApiProperty({ description: '主机地址' })
  @Column({ type: 'varchar', length: 255 })
  hostname: string;

  @ApiProperty({ description: 'SSH 端口' })
  @Column({ type: 'int', default: 22 })
  port: number;

  @ApiProperty({ description: '登录用户名' })
  @Column({ type: 'varchar', length: 100, default: 'root' })
  username: string;

  @ApiProperty({ description: '认证方式', enum: ['password', 'key'] })
  @Column({ type: 'varchar', length: 20, default: 'password' })
  authType: string;

  @ApiProperty({ description: '关联密钥 ID' })
  @Column({ type: 'uuid', nullable: true })
  keyId: string;

  @ApiProperty({ description: '加密后的密码' })
  @Column({ type: 'text', nullable: true, select: false })
  passwordEncrypted: string;

  @ApiProperty({ description: '分组名称' })
  @Column({ type: 'varchar', length: 100, nullable: true, default: 'default' })
  groupName: string;

  @ApiProperty({ description: '标签' })
  @Column({ type: 'simple-json', nullable: true })
  tags: string[];

  @ApiProperty({ description: '是否收藏' })
  @Column({ type: 'boolean', default: false })
  isFavorite: boolean;

  @ApiProperty({ description: '备注' })
  @Column({ type: 'varchar', length: 500, nullable: true })
  remark: string;

  @ApiProperty({ description: '创建者' })
  @Column({ type: 'varchar', length: 100, nullable: true })
  createdBy: string;

  @ApiProperty({ description: '创建时间' })
  @CreateDateColumn()
  createdAt: Date;

  @ApiProperty({ description: '更新时间' })
  @UpdateDateColumn()
  updatedAt: Date;
}
