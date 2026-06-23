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

@Entity('plot_narrative_budgets')
@Index(['novelId', 'chapterNumber'], { unique: true })
export class NarrativeBudget {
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

  @Column({ type: 'int', default: 2, name: 'max_new_storylines' })
  maxNewStorylines: number;

  @Column({ type: 'int', default: 1, name: 'debt_closures_allowed' })
  debtClosuresAllowed: number;

  @Column({ type: 'int', default: 2, name: 'allowed_reveal_level' })
  allowedRevealLevel: number;

  @Column({
    type: 'varchar',
    length: 50,
    default: 'development',
  })
  phase: string;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;
}
