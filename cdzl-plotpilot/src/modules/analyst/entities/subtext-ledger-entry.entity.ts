import {
  Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, UpdateDateColumn,
  ManyToOne, JoinColumn, Index,
} from 'typeorm';
import { Novel } from '../../novels/entities/novel.entity';
import { User } from '../../users/entities/user.entity';

/** 伏笔账本条目（潜台词账本） */
@Entity('plot_subtext_ledger_entries')
export class SubtextLedgerEntry {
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

  @Column({ type: 'int', default: 1 })
  chapter: number;

  @Column({ type: 'uuid', name: 'character_id', nullable: true })
  characterId: string;

  @Column({ type: 'text', default: '' })
  question: string;

  @Column({ type: 'varchar', length: 50, default: 'pending' })
  status: string;

  @Column({ type: 'int', name: 'consumed_at_chapter', nullable: true })
  consumedAtChapter: number;

  @Column({ type: 'int', name: 'suggested_resolve_chapter', nullable: true })
  suggestedResolveChapter: number;

  @Column({ type: 'int', default: 1 })
  importance: number;

  @Column({ type: 'boolean', name: 'is_priority_for_chapter', default: false })
  isPriorityForChapter: boolean;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt: Date;
}
