import {
  Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, UpdateDateColumn,
  ManyToOne, JoinColumn, Index,
} from 'typeorm';
import { Novel } from '../../novels/entities/novel.entity';
import { User } from '../../users/entities/user.entity';

/** 统一快照（合并 Checkpoint + Snapshot） */
@Entity('plot_unified_snapshots')
export class UnifiedSnapshot {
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

  @Column({ type: 'uuid', name: 'parent_snapshot_id', nullable: true })
  parentSnapshotId: string;

  @Column({ type: 'varchar', length: 100, name: 'branch_name', default: 'main' })
  branchName: string;

  @Column({ type: 'varchar', length: 50, name: 'trigger_type' })
  triggerType: string;

  @Column({ type: 'varchar', length: 255 })
  name: string;

  @Column({ type: 'text', nullable: true })
  description: string;

  @Column({ type: 'jsonb', name: 'chapter_pointers', default: '[]' })
  chapterPointers: string[];

  @Column({ type: 'jsonb', name: 'story_state', default: '{}' })
  storyState: Record<string, any>;

  @Column({ type: 'jsonb', name: 'character_masks', default: '{}' })
  characterMasks: Record<string, any>;

  @Column({ type: 'jsonb', name: 'emotion_ledger', default: '{}' })
  emotionLedger: Record<string, any>;

  @Column({ type: 'jsonb', name: 'active_foreshadows', default: '[]' })
  activeForeshadows: string[];

  @Column({ type: 'text', default: '' })
  outline: string;

  @Column({ type: 'text', name: 'recent_chapters_summary', default: '' })
  recentChaptersSummary: string;

  @Column({ type: 'jsonb', name: 'bible_state', default: '{}' })
  bibleState: Record<string, any>;

  @Column({ type: 'jsonb', name: 'foreshadow_state', default: '{}' })
  foreshadowState: Record<string, any>;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt: Date;
}
