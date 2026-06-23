import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, ManyToOne, JoinColumn, Index } from 'typeorm';
import { Novel } from '../../novels/entities/novel.entity';
import { User } from '../../users/entities/user.entity';

@Entity('plot_anti_ai_reports')
@Index(['novelId', 'chapterNumber'], { unique: true })
export class AntiAIReport {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Column({ type: 'uuid' }) novelId: string;
  @ManyToOne(() => Novel, { onDelete: 'CASCADE' }) @JoinColumn({ name: 'novelId' }) novel: Novel;

  @Column({ type: 'uuid', name: 'user_id' })
  @Index()
  userId: string;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  user: User;

  @Column({ type: 'int' }) chapterNumber: number;
  @Column({ type: 'float', default: 0 }) aiProbability: number;
  @Column({ type: 'jsonb', default: [] }) flaggedPhrases: string[];
  @Column({ type: 'jsonb', default: {} }) styleMarkers: Record<string, any>;
  @Column({ type: 'float', default: 0 }) humanScore: number;
  @CreateDateColumn() createdAt: Date;
}
