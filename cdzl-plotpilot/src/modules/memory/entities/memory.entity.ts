import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  ManyToOne,
  JoinColumn,
} from 'typeorm';
import { Novel } from '../../novels/entities/novel.entity';
import { Chapter } from '../../chapters/entities/chapter.entity';
import { User } from '../../users/entities/user.entity';

@Entity('plot_memories')
export class Memory {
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

  @Column({ type: 'varchar', length: 50, default: 'event', name: 'memory_type' })
  memoryType: string;

  @Column({ type: 'varchar', length: 255 })
  title: string;

  @Column({ type: 'text' })
  content: string;

  @Column({ type: 'varchar', length: 255, nullable: true, name: 'embedding_id' })
  embeddingId: string;

  @Column({ type: 'int', default: 0 })
  importance: number;

  @Column({ type: 'text', array: true, default: '{}' })
  tags: string[];

  @Column({ type: 'uuid', nullable: true, name: 'source_chapter_id' })
  sourceChapterId: string;

  @ManyToOne(() => Chapter, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'source_chapter_id' })
  sourceChapter: Chapter;

  @Column({ type: 'uuid', array: true, default: '{}', name: 'related_character_ids' })
  relatedCharacterIds: string[];

  @Column({ type: 'uuid', array: true, default: '{}', name: 'related_location_ids' })
  relatedLocationIds: string[];

  @Column({ type: 'uuid', array: true, default: '{}', name: 'related_prop_ids' })
  relatedPropIds: string[];

  @Column({ type: 'boolean', default: false, name: 'is_recalled' })
  isRecalled: boolean;

  @Column({ type: 'int', default: 0, name: 'recall_count' })
  recallCount: number;

  @Column({ type: 'timestamptz', nullable: true, name: 'last_recalled_at' })
  lastRecalledAt: Date;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt: Date;
}
