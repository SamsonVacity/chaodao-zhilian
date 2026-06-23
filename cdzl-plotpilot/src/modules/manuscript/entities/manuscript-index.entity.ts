import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  ManyToOne,
  JoinColumn,
  Index,
} from 'typeorm';
import { Novel } from '../../novels/entities/novel.entity';
import { Chapter } from '../../chapters/entities/chapter.entity';
import { User } from '../../users/entities/user.entity';

@Entity('plot_manuscript_index')
export class ManuscriptIndex {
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

  @Column({ type: 'uuid', nullable: true, name: 'chapter_id' })
  chapterId: string;

  @ManyToOne(() => Chapter, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'chapter_id' })
  chapter: Chapter;

  @Column({ type: 'varchar', length: 50, name: 'entry_type' })
  entryType: string;

  @Column({ type: 'varchar', length: 50, nullable: true, name: 'entity_type' })
  entityType: string;

  @Column({ type: 'uuid', nullable: true, name: 'entity_id' })
  entityId: string;

  @Column({ type: 'varchar', length: 255, name: 'entity_name' })
  entityName: string;

  @Column({ type: 'text', nullable: true, name: 'content_snippet' })
  contentSnippet: string;

  @Column({ type: 'int', nullable: true, name: 'position_start' })
  positionStart: number;

  @Column({ type: 'int', nullable: true, name: 'position_end' })
  positionEnd: number;

  @Column({ type: 'jsonb', default: {}, name: 'metadata' })
  metadata: Record<string, any>;

  @Column({ type: 'varchar', length: 255, nullable: true, name: 'embedding_id' })
  embeddingId: string;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;
}
