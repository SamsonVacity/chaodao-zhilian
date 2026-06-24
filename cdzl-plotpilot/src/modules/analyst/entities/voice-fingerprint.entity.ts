import {
  Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, UpdateDateColumn,
  ManyToOne, JoinColumn, Index,
} from 'typeorm';
import { Novel } from '../../novels/entities/novel.entity';
import { User } from '../../users/entities/user.entity';

/** 文风指纹统计 — analyst 模块专用 */
@Entity('plot_analyst_voice_fingerprints')
export class VoiceFingerprint {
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

  @Column({ type: 'float', name: 'adjective_density', default: 0 })
  adjectiveDensity: number;

  @Column({ type: 'float', name: 'avg_sentence_length', default: 0 })
  avgSentenceLength: number;

  @Column({ type: 'int', name: 'sentence_count', default: 0 })
  sentenceCount: number;

  @Column({ type: 'int', name: 'sample_count', default: 0 })
  sampleCount: number;

  @Column({ type: 'varchar', length: 100, name: 'pov_character_id', nullable: true })
  povCharacterId: string;

  @Column({ type: 'timestamptz', name: 'last_updated', nullable: true })
  lastUpdated: Date;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt: Date;
}
