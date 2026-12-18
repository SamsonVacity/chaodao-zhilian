import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  Index,
  ManyToOne,
  JoinColumn,
} from 'typeorm';
import { ApiProperty } from '@nestjs/swagger';
import { User } from '../../users/entities/user.entity';

/** 用户上传的源图。文件落在自持目录，数据库只存相对路径。 */
@Entity('meme_assets')
export class MemeAsset {
  @ApiProperty({ description: '素材 ID' })
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @ApiProperty({ description: '所属用户 ID' })
  @Column({ type: 'uuid' })
  @Index()
  userId: string;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'userId' })
  user: User;

  @ApiProperty({ description: '文件名（相对存储目录）' })
  @Column({ type: 'varchar', length: 255 })
  fileName: string;

  @ApiProperty({ description: '原始文件名' })
  @Column({ type: 'varchar', length: 255, nullable: true })
  originalName: string;

  @ApiProperty({ description: 'MIME 类型' })
  @Column({ type: 'varchar', length: 100 })
  mimeType: string;

  @ApiProperty({ description: '字节数' })
  @Column({ type: 'bigint', default: 0 })
  sizeBytes: number;

  @CreateDateColumn()
  createdAt: Date;
}
