import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  Index,
} from 'typeorm';
import { ApiProperty } from '@nestjs/swagger';

@Entity('announcements')
export class Announcement {
  @ApiProperty({ description: '公告 ID' })
  @PrimaryGeneratedColumn()
  id: number;

  @ApiProperty({ description: '公告标题' })
  @Column({ type: 'varchar', length: 200 })
  title: string;

  @ApiProperty({ description: '公告内容（Markdown）' })
  @Column({ type: 'text' })
  content: string;

  @ApiProperty({ description: '版本号' })
  @Column({ type: 'varchar', length: 20, nullable: true })
  version: string;

  @ApiProperty({ description: '公告类型 (update/notice/maintenance)' })
  @Column({ type: 'varchar', length: 20, default: 'update' })
  type: string;

  @ApiProperty({ description: '是否已发布' })
  @Column({ type: 'boolean', default: true })
  isPublished: boolean;

  @ApiProperty({ description: '是否置顶' })
  @Column({ type: 'boolean', default: false })
  isPinned: boolean;

  @ApiProperty({ description: 'Git commit 范围（用于去重）' })
  @Column({ type: 'varchar', length: 100, nullable: true })
  @Index()
  commitRange: string;

  @ApiProperty({ description: '已读用户 ID 列表（JSON 数组）' })
  @Column({ type: 'text', default: '[]' })
  readBy: string;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
