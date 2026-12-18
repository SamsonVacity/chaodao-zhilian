import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  Index,
  ManyToOne,
  JoinColumn,
} from 'typeorm';
import { ApiProperty } from '@nestjs/swagger';
import { User } from '../../users/entities/user.entity';

/** 一次生成任务。状态：queued / processing / succeeded / failed。 */
@Entity('meme_generations')
export class MemeGeneration {
  @ApiProperty({ description: '任务 ID' })
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @ApiProperty({ description: '所属用户 ID' })
  @Column({ type: 'uuid' })
  @Index()
  userId: string;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'userId' })
  user: User;

  @ApiProperty({ description: '模板 key' })
  @Column({ type: 'varchar', length: 100 })
  templateKey: string;

  @ApiProperty({ description: '文案（JSON 字符串数组）' })
  @Column({ type: 'text', nullable: true })
  textsJson: string;

  @ApiProperty({ description: '源图 ID 列表（JSON 字符串数组）' })
  @Column({ type: 'text', nullable: true })
  assetIdsJson: string;

  @ApiProperty({ description: '渲染选项（JSON 字符串）' })
  @Column({ type: 'text', nullable: true })
  optionsJson: string;

  @ApiProperty({ description: '任务状态' })
  @Column({ type: 'varchar', length: 20, default: 'queued' })
  @Index()
  status: string;

  @ApiProperty({ description: '生成文件名（相对存储目录）' })
  @Column({ type: 'varchar', length: 255, nullable: true })
  fileName: string;

  @ApiProperty({ description: 'MIME 类型' })
  @Column({ type: 'varchar', length: 100, nullable: true })
  mimeType: string;

  @ApiProperty({ description: '字节数' })
  @Column({ type: 'bigint', nullable: true })
  sizeBytes: number;

  @ApiProperty({ description: 'GIF 帧数', required: false })
  @Column({ type: 'int', nullable: true })
  frames: number | null;

  @ApiProperty({ description: '失败原因', required: false })
  @Column({ type: 'text', nullable: true })
  error: string | null;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
