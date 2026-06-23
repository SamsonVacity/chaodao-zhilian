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
import { AntiAiRule } from './anti-ai-rule.entity';

/** AI 防御扫描结果 */
@Entity('anti_ai_scans')
@Index(['novelId', 'chapterNumber'])
@Index(['novelId', 'severity'])
@Index(['handled'])
export class AntiAiScan {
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

  /** 命中的规则 ID */
  @Column({ type: 'uuid', name: 'rule_id', nullable: true })
  ruleId: string;

  @ManyToOne(() => AntiAiRule, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'rule_id' })
  rule: AntiAiRule;

  /** 被标记的文本 */
  @Column({ type: 'text', name: 'matched_text' })
  matchedText: string;

  /** 字符偏移位置 */
  @Column({ type: 'int', name: 'position', nullable: true })
  position: number;

  /** low / medium / high / critical */
  @Column({ type: 'varchar', length: 20, name: 'severity' })
  severity: string;

  /** 0=pending, 1=resolved, 2=whitelisted */
  @Column({ type: 'int', name: 'handled', default: 0 })
  handled: number;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt: Date;
}
