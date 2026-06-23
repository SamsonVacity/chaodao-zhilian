import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  Index,
  ManyToOne,
  JoinColumn,
} from 'typeorm';
import { Novel } from '../../novels/entities/novel.entity';
import { User } from '../../users/entities/user.entity';

@Entity('plot_storylines')
@Index(['novelId', 'canonicalId'])
export class Storyline {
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

  @Column({ type: 'varchar', length: 100, name: 'storyline_id' })
  storylineId: string;

  @Column({ type: 'varchar', length: 100, name: 'canonical_id' })
  canonicalId: string;

  @Column({ type: 'varchar', length: 255 })
  title: string;

  @Column({
    type: 'varchar',
    length: 50,
    default: 'subplot',
  })
  type: string;

  @Column({
    type: 'varchar',
    length: 50,
    default: 'active',
  })
  status: string;

  @Column({ type: 'int', name: 'start_chapter' })
  startChapter: number;

  @Column({ type: 'int', nullable: true, name: 'estimated_end_chapter' })
  estimatedEndChapter: number;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt: Date;
}
