import {
  Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, UpdateDateColumn,
  ManyToOne, JoinColumn, Index,
} from 'typeorm';
import { Novel } from '../../novels/entities/novel.entity';
import { User } from '../../users/entities/user.entity';

@Entity('plot_chapter_blueprints')
@Index(['novelId', 'chapterNumber'], { unique: true })
export class ChapterBlueprint {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  novelId: string;

  @ManyToOne(() => Novel, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'novelId' })
  novel: Novel;

  @Column({ type: 'uuid', name: 'user_id' })
  @Index()
  userId: string;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  user: User;

  @Column({ type: 'int' })
  chapterNumber: number;

  @Column({ type: 'varchar', length: 50, default: 'development' })
  phase: string;

  @Column({ type: 'jsonb', default: {} })
  beatContract: Record<string, any>;

  @Column({ type: 'jsonb', default: [] })
  foreshadowInjections: Record<string, any>[];

  @Column({ type: 'jsonb', default: {} })
  characterFocus: Record<string, any>;

  @Column({ type: 'int', default: 3000 })
  wordBudget: number;

  @Column({ type: 'varchar', length: 50, default: 'PLANNED' })
  status: string;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
