import {
  Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, UpdateDateColumn,
  ManyToOne, JoinColumn, Index,
} from 'typeorm';
import { Novel } from '../../novels/entities/novel.entity';
import { User } from '../../users/entities/user.entity';

/** 文风样本（AI原文 + 作者改稿对） — analyst 模块专用 */
@Entity('plot_analyst_voice_samples')
export class VoiceSample {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid', name: 'novel_id' })
  novelId: string;

  @ManyToOne(() => Novel, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'novel_id' })
  novel: Novel;

  @Column({ type: 'uuid', name: 'user_id' })
  @Index()
  userId: string;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  user: User;

  @Column({ type: 'int', name: 'chapter_number' })
  chapterNumber: number;

  @Column({ type: 'varchar', length: 100, name: 'scene_type', default: 'general' })
  sceneType: string;

  @Column({ type: 'text', name: 'ai_original' })
  aiOriginal: string;

  @Column({ type: 'text', name: 'author_refined' })
  authorRefined: string;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt: Date;
}
