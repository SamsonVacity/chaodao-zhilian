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
import { Novel } from '../../novels/entities/novel.entity';
import { User } from '../../users/entities/user.entity';

@Entity('plot_character_projections')
@Index(['novelId', 'characterId', 'chapterNumber'], { unique: true })
export class CharacterProjection {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid', name: 'user_id' })
  userId: string;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  user: User;

  @Column({ type: 'uuid', name: 'novel_id' })
  novelId: string;

  @ManyToOne(() => Novel, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'novel_id' })
  novel: Novel;

  @Column({ type: 'varchar', length: 100, name: 'character_id' })
  characterId: string;

  @Column({ type: 'int', name: 'chapter_number' })
  chapterNumber: number;

  @Column({ type: 'text', default: '', name: 'public_face' })
  publicFace: string;

  @Column({ type: 'text', default: '', name: 'core_belief' })
  coreBelief: string;

  @Column({ type: 'text', array: true, default: '{}' })
  taboos: string[];

  @Column({ type: 'text', array: true, default: '{}' })
  traumas: string[];

  @Column({ type: 'text', array: true, default: '{}' })
  drives: string[];

  @Column({ type: 'text', default: '', name: 'voice_fingerprint' })
  voiceFingerprint: string;

  @Column({ type: 'text', array: true, default: '{}', name: 'active_wounds' })
  activeWounds: string[];

  @Column({ type: 'text', array: true, default: '{}', name: 'narrative_debts' })
  narrativeDebts: string[];

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt: Date;
}
