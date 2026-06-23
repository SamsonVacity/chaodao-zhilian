import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  ManyToOne,
  JoinColumn,
  Index,
} from 'typeorm';
import { Novel } from '../../novels/entities/novel.entity';
import { User } from '../../users/entities/user.entity';

@Entity('plot_narrative_contracts')
@Index(['novelId'], { unique: true })
export class NarrativeContract {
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

  @Column({ type: 'text', default: '', name: 'book_promise' })
  bookPromise: string;

  @Column({ type: 'text', default: '', name: 'core_question' })
  coreQuestion: string;

  @Column({ type: 'text', array: true, default: '{}', name: 'theme_anchors' })
  themeAnchors: string[];

  @Column({ type: 'text', array: true, default: '{}', name: 'forbidden_early_resolutions' })
  forbiddenEarlyResolutions: string[];

  @Column({ type: 'jsonb', default: {}, name: 'reveal_budget' })
  revealBudget: Record<string, any>;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt: Date;
}
