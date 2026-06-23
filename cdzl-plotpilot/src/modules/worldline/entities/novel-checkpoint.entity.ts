import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  ManyToOne,
  JoinColumn,
} from 'typeorm';
import { Novel } from '../../novels/entities/novel.entity';

@Entity('novel_checkpoints')
export class NovelCheckpoint {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid', name: 'novel_id' })
  novelId: string;

  @ManyToOne(() => Novel, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'novel_id' })
  novel: Novel;

  @Column({ type: 'uuid', nullable: true, name: 'parent_id' })
  parentId: string;

  @ManyToOne(() => NovelCheckpoint, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'parent_id' })
  parent: NovelCheckpoint;

  @Column({ type: 'varchar', length: 100, default: 'main', name: 'branch_name' })
  branchName: string;

  @Column({ type: 'varchar', length: 50, name: 'trigger_type' })
  triggerType: string;

  @Column({ type: 'varchar', length: 500 })
  name: string;

  @Column({ type: 'text', nullable: true })
  description: string;

  @Column({ type: 'text', default: '[]', name: 'chapter_pointers' })
  chapterPointers: string;

  @Column({ type: 'int', nullable: true, name: 'anchor_chapter' })
  anchorChapter: number;

  @Column({ type: 'text', default: '{}', name: 'story_state' })
  storyState: string;

  @Column({ type: 'text', default: '{}', name: 'character_masks' })
  characterMasks: string;

  @Column({ type: 'text', default: '{}', name: 'emotion_ledger' })
  emotionLedger: string;

  @Column({ type: 'text', default: '[]', name: 'active_foreshadows' })
  activeForeshadows: string;

  @Column({ type: 'text', default: '', name: 'outline' })
  outline: string;

  @Column({ type: 'text', default: '', name: 'recent_summary' })
  recentSummary: string;

  @Column({ type: 'text', default: '{}', name: 'bible_state' })
  bibleState: string;

  @Column({ type: 'text', default: '{}', name: 'foreshadow_state' })
  foreshadowState: string;

  @Column({ type: 'int', default: 1, name: 'is_active' })
  isActive: number;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;
}
