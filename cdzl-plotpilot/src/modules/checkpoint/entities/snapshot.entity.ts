import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  JoinColumn,
  ManyToOne,
} from 'typeorm';
import { Checkpoint } from './checkpoint.entity';
import { Novel } from '../../novels/entities/novel.entity';

@Entity('plot_snapshots')
export class Snapshot {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid', name: 'checkpoint_id' })
  checkpointId: string;

  @ManyToOne(() => Checkpoint, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'checkpoint_id' })
  checkpoint: Checkpoint;

  @Column({ type: 'uuid', name: 'novel_id' })
  novelId: string;

  @ManyToOne(() => Novel, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'novel_id' })
  novel: Novel;

  @Column({ type: 'varchar', length: 50, name: 'snapshot_type', default: 'manual' })
  snapshotType: string;

  @Column({ type: 'text', nullable: true })
  summary: string;

  @Column({ type: 'text', name: 'content_snapshot', nullable: true })
  contentSnapshot: string;

  @Column({ type: 'jsonb', name: 'bible_snapshot', nullable: true })
  bibleSnapshot: Record<string, any>;

  @Column({ type: 'jsonb', name: 'planning_snapshot', nullable: true })
  planningSnapshot: Record<string, any>;

  @Column({ type: 'jsonb', name: 'character_states', nullable: true })
  characterStates: Record<string, any>;

  @Column({ type: 'jsonb', default: {} })
  stats: Record<string, any>;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;
}
