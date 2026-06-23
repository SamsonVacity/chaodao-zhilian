import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  ManyToOne,
  JoinColumn,
  Index,
} from 'typeorm';
import { Novel } from '../../novels/entities/novel.entity';
import { User } from '../../users/entities/user.entity';

@Entity('plot_style_drifts')
@Index(['novelId', 'chapterNumber'])
export class StyleDrift {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid', name: 'novel_id' })
  novelId: string;

  @ManyToOne(() => Novel, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'novel_id' })
  novel: Novel;

  @Column({ type: 'uuid', name: 'user_id' })
  @Index()
  userId: string;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  user: User;

  @Column({ type: 'int', name: 'chapter_number' })
  chapterNumber: number;

  @Column({ type: 'double precision', name: 'drift_score' })
  driftScore: number;

  @Column({ type: 'jsonb', name: 'details_json' })
  detailsJson: Record<string, any>;

  @Column({
    type: 'uuid',
    nullable: true,
    name: 'compared_to_fingerprint_id',
  })
  comparedToFingerprintId: string;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;
}
