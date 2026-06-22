import {
  Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, UpdateDateColumn,
  ManyToOne, JoinColumn, Index,
} from 'typeorm';
import { Novel } from '../../novels/entities/novel.entity';

@Entity('plot_act_plans')
@Index(['novelId', 'actNumber'], { unique: true })
export class ActPlan {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  novelId: string;

  @ManyToOne(() => Novel, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'novelId' })
  novel: Novel;

  @Column({ type: 'int' })
  actNumber: number;

  @Column({ type: 'int' })
  startChapter: number;

  @Column({ type: 'int' })
  endChapter: number;

  @Column({ type: 'jsonb', default: [] })
  majorEvents: Record<string, any>[];

  @Column({ type: 'jsonb', default: [] })
  characterArcs: Record<string, any>[];

  @Column({ type: 'jsonb', default: [] })
  themesExplored: string[];

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
