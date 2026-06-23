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

/** AI 防御规则 */
@Entity('anti_ai_rules')
@Index(['novelId'])
@Index(['category'])
@Index(['isActive'])
export class AntiAiRule {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  /** Null = 全局规则 */
  @Column({ type: 'uuid', name: 'novel_id', nullable: true })
  novelId: string;

  @ManyToOne(() => Novel, { onDelete: 'CASCADE', nullable: true })
  @JoinColumn({ name: 'novel_id' })
  novel: Novel;

  @Column({ type: 'uuid', name: 'user_id' })
  @Index()
  userId: string;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  user: User;

  /** 检测用正则表达式 */
  @Column({ type: 'text', name: 'pattern' })
  pattern: string;

  /** low / medium / high / critical */
  @Column({ type: 'varchar', length: 20, name: 'severity' })
  severity: string;

  /** cliche / behavior / voice / structure */
  @Column({ type: 'varchar', length: 30, name: 'category' })
  category: string;

  /** 为什么这个模式有问题 */
  @Column({ type: 'text', name: 'description', nullable: true })
  description: string;

  /** 建议修改方案 */
  @Column({ type: 'text', name: 'replacement_hint', nullable: true })
  replacementHint: string;

  @Column({ type: 'int', name: 'is_active', default: 1 })
  isActive: number;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt: Date;
}
