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

@Entity('plot_evolution_states')
@Index(['novelId', 'chapterNumber'], { unique: true })
export class EvolutionState {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid', name: 'user_id' })
  @Index()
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

  @Column({ type: 'jsonb', default: {}, name: 'scene_state' })
  sceneState: Record<string, any>;

  @Column({ type: 'jsonb', default: {}, name: 'emotional_residue' })
  emotionalResidue: Record<string, any>;

  @Column({ type: 'jsonb', default: [], name: 'completed_events' })
  completedEvents: string[];

  @Column({ type: 'jsonb', default: [], name: 'patches' })
  patches: Record<string, any>[];

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt: Date;
}
