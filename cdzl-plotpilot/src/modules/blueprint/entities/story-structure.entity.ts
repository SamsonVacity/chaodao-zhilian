import {
  Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, UpdateDateColumn,
  ManyToOne, JoinColumn, Index,
} from 'typeorm';
import { Novel } from '../../novels/entities/novel.entity';

@Entity('plot_story_structures')
@Index(['novelId'], { unique: true })
export class StoryStructure {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  novelId: string;

  @ManyToOne(() => Novel, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'novelId' })
  novel: Novel;

  @Column({ type: 'varchar', length: 50, default: 'THREE_ACT' })
  structureType: string;

  @Column({ type: 'jsonb', default: [] })
  acts: Record<string, any>[];

  @Column({ type: 'jsonb', default: [] })
  majorEvents: Record<string, any>[];

  @Column({ type: 'jsonb', default: [] })
  characterArcs: Record<string, any>[];

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
