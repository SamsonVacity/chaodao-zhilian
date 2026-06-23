import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  ManyToOne,
  JoinColumn,
} from 'typeorm';
import { Novel } from '../../novels/entities/novel.entity';
import { NovelCheckpoint } from './novel-checkpoint.entity';

@Entity('novel_branches')
export class NovelBranch {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid', name: 'novel_id' })
  novelId: string;

  @ManyToOne(() => Novel, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'novel_id' })
  novel: Novel;

  @Column({ type: 'varchar', length: 200 })
  name: string;

  @Column({ type: 'uuid', name: 'head_id' })
  headId: string;

  @ManyToOne(() => NovelCheckpoint, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'head_id' })
  head: NovelCheckpoint;

  @Column({ type: 'int', default: 0, name: 'is_default' })
  isDefault: number;

  @Column({ type: 'uuid', nullable: true, name: 'storyline_id' })
  storylineId: string;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;
}
