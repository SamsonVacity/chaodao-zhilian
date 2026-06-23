import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  ManyToOne,
  JoinColumn,
  Index,
} from 'typeorm';
import { Novel } from '../../novels/entities/novel.entity';
import { Chapter } from '../../chapters/entities/chapter.entity';
import { User } from '../../users/entities/user.entity';

@Entity('plot_chapter_budgets')
export class ChapterBudget {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid', name: 'user_id' })
  @Index()
  userId: string;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  user: User;

  @Column({ type: 'uuid', name: 'novel_id' })
  novelId: string;

  @ManyToOne(() => Novel, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'novel_id' })
  novel: Novel;

  @Column({ type: 'uuid', nullable: true, name: 'chapter_id' })
  chapterId: string;

  @ManyToOne(() => Chapter, { onDelete: 'SET NULL' })
  @JoinColumn({ name: 'chapter_id' })
  chapter: Chapter;

  @Column({ type: 'int', default: 3000, name: 'target_word_count' })
  targetWordCount: number;

  @Column({ type: 'int', default: 2000, name: 'min_word_count' })
  minWordCount: number;

  @Column({ type: 'int', default: 5000, name: 'max_word_count' })
  maxWordCount: number;

  @Column({
    type: 'varchar',
    length: 50,
    nullable: true,
    name: 'pacing_target',
  })
  pacingTarget: string;

  @Column({ type: 'jsonb', default: {}, name: 'beat_allocation' })
  beatAllocation: any;

  @Column({ type: 'jsonb', default: {}, name: 'style_guidelines' })
  styleGuidelines: any;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt: Date;
}
