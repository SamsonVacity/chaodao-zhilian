import {
  Entity,
  Column,
  PrimaryGeneratedColumn,
  CreateDateColumn,
  UpdateDateColumn,
  ManyToOne,
  JoinColumn,
  Index,
} from 'typeorm';
import { Novel } from '../../novels/entities/novel.entity';
import { User } from '../../users/entities/user.entity';

@Entity('narrative_events')
@Index(['novelId', 'chapterNumber'])
export class NarrativeEvent {
  @PrimaryGeneratedColumn('uuid', { name: 'event_id' })
  eventId: string;

  @Column({ name: 'novel_id', type: 'varchar' })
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

  @Column({ name: 'chapter_number', type: 'integer' })
  chapterNumber: number;

  @Column({ name: 'event_summary', type: 'text', nullable: true })
  eventSummary: string;

  /** JSON 数组 — 事件标签 */
  @Column({ type: 'text', nullable: true })
  tags: string;

  /** JSON 数组 — 已应用的 mutations */
  @Column({ type: 'text', nullable: true })
  mutations: string;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt: Date;
}
