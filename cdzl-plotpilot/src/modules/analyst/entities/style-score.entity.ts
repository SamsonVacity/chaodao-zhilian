import {
  Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, UpdateDateColumn,
  ManyToOne, JoinColumn, Index,
} from 'typeorm';
import { Novel } from '../../novels/entities/novel.entity';
import { User } from '../../users/entities/user.entity';

/** 文风漂移评分 */
@Entity('plot_style_scores')
export class StyleScore {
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

  @Column({ type: 'float', name: 'similarity_score', default: 0 })
  similarityScore: number;

  @Column({ type: 'float', name: 'adjective_density', default: 0 })
  adjectiveDensity: number;

  @Column({ type: 'float', name: 'avg_sentence_length', default: 0 })
  avgSentenceLength: number;

  @Column({ type: 'int', name: 'sentence_count', default: 0 })
  sentenceCount: number;

  @Column({ type: 'boolean', name: 'drift_alert', default: false })
  driftAlert: boolean;

  @Column({ type: 'timestamptz', name: 'computed_at', nullable: true })
  computedAt: Date;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt: Date;
}
