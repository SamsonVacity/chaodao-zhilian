import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  ManyToOne,
  JoinColumn,
} from 'typeorm';
import { Novel } from '../../novels/entities/novel.entity';
import { Chapter } from '../../chapters/entities/chapter.entity';
import { GovernanceRule } from './governance-rule.entity';
import { User } from '../../users/entities/user.entity';

@Entity('plot_governance_checks')
export class GovernanceCheck {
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

  @Column({ type: 'uuid', nullable: true, name: 'chapter_id' })
  chapterId: string;

  @ManyToOne(() => Chapter, { onDelete: 'SET NULL' })
  @JoinColumn({ name: 'chapter_id' })
  chapter: Chapter;

  @Column({ type: 'uuid', nullable: true, name: 'rule_id' })
  ruleId: string;

  @ManyToOne(() => GovernanceRule, { onDelete: 'SET NULL' })
  @JoinColumn({ name: 'rule_id' })
  rule: GovernanceRule;

  @Column({
    type: 'varchar',
    length: 50,
    name: 'check_type',
  })
  checkType: string;

  @Column({
    type: 'varchar',
    length: 20,
    default: 'pending',
  })
  status: string;

  @Column({
    type: 'decimal',
    precision: 5,
    scale: 2,
    nullable: true,
  })
  score: number;

  @Column({ type: 'jsonb', default: {} })
  details: any;

  @Column({ type: 'text', array: true, default: [] })
  suggestions: string[];

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;
}
