import {
  Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, UpdateDateColumn,
  ManyToOne, JoinColumn, Index,
} from 'typeorm';
import { Novel } from '../../novels/entities/novel.entity';
import { User } from '../../users/entities/user.entity';

/** 读者模拟反馈 */
@Entity('plot_reader_feedbacks')
export class ReaderFeedback {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid', name: 'novel_id' })
  novelId: string;

  @Column({ type: 'uuid', name: 'user_id' })
  @Index()
  userId: string;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  user: User;

  @ManyToOne(() => Novel, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'novel_id' })
  novel: Novel;

  @Column({ type: 'int', name: 'chapter_number' })
  chapterNumber: number;

  @Column({ type: 'varchar', length: 50, default: 'hardcore' })
  persona: string;

  @Column({ type: 'float', name: 'suspense_retention', default: 50 })
  suspenseRetention: number;

  @Column({ type: 'float', name: 'thrill_score', default: 50 })
  thrillScore: number;

  @Column({ type: 'float', name: 'churn_risk', default: 30 })
  churnRisk: number;

  @Column({ type: 'float', name: 'emotional_resonance', default: 50 })
  emotionalResonance: number;

  @Column({ type: 'text', name: 'one_line_verdict', default: '' })
  oneLineVerdict: string;

  @Column({ type: 'jsonb', default: '[]' })
  highlights: string[];

  @Column({ type: 'jsonb', name: 'pain_points', default: '[]' })
  painPoints: string[];

  @Column({ type: 'jsonb', default: '[]' })
  suggestions: string[];

  @Column({ type: 'float', name: 'overall_readability', default: 50 })
  overallReadability: number;

  @Column({ type: 'varchar', length: 50, name: 'chapter_hook_strength', default: 'medium' })
  chapterHookStrength: string;

  @Column({ type: 'text', name: 'pacing_verdict', default: '' })
  pacingVerdict: string;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt: Date;
}
