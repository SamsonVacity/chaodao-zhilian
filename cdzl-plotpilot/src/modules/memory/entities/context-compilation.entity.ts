import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  Index,
  ManyToOne,
  JoinColumn,
} from 'typeorm';
import { Novel } from '../../novels/entities/novel.entity';
import { User } from '../../users/entities/user.entity';

@Entity('plot_context_compilations')
@Index(['novelId', 'chapterNumber'], { unique: true })
export class ContextCompilation {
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

  @Column({ type: 'int', name: 'chapter_number' })
  chapterNumber: number;

  @Column({ type: 'jsonb', default: {}, name: 't0_lock' })
  t0Lock: Record<string, any>;

  @Column({ type: 'jsonb', default: {}, name: 't1_context' })
  t1Context: Record<string, any>;

  @Column({ type: 'jsonb', default: {}, name: 't2_context' })
  t2Context: Record<string, any>;

  @Column({ type: 'jsonb', default: {}, name: 't3_context' })
  t3Context: Record<string, any>;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;
}
