import {
  Entity,
  Column,
  PrimaryGeneratedColumn,
  CreateDateColumn,
  ManyToOne,
  JoinColumn,
  Index,
} from 'typeorm';
import { Novel } from '../../novels/entities/novel.entity';
import { User } from '../../users/entities/user.entity';

@Entity('macro_diagnosis_results')
@Index(['novelId', 'createdAt'], { where: '"resolved" = 0' })
export class MacroDiagnosisResult {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'novel_id', type: 'varchar' })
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

  /** 触发原因：每10章检查点 / 第N幕完成 / 手动触发 */
  @Column({ name: 'trigger_reason', type: 'varchar', length: 128 })
  triggerReason: string;

  /** 扫描的人设标签（如 "冷酷"） */
  @Column({ type: 'varchar', length: 64 })
  trait: string;

  /** 冲突标签 JSON 数组 */
  @Column({ name: 'conflict_tags', type: 'text', nullable: true })
  conflictTags: string;

  /** 断点列表 JSON 数组 */
  @Column({ type: 'text', default: '[]' })
  breakpoints: string;

  @Column({ name: 'breakpoint_count', type: 'integer', default: 0 })
  breakpointCount: number;

  @Column({ type: 'varchar', length: 32, default: 'completed' })
  status: string;

  @Column({ type: 'integer', default: 0 })
  resolved: number;

  @Column({ name: 'resolved_at', type: 'text', nullable: true })
  resolvedAt: string;

  @Column({ name: 'resolved_by', type: 'varchar', length: 32, nullable: true })
  resolvedBy: string;

  @Column({ name: 'error_message', type: 'text', nullable: true })
  errorMessage: string;

  /** 静默注入的系统修正指令 */
  @Column({ name: 'context_patch', type: 'text', nullable: true })
  contextPatch: string;

  @Column({ name: 'total_words_at_run', type: 'integer', default: 0 })
  totalWordsAtRun: number;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;
}
