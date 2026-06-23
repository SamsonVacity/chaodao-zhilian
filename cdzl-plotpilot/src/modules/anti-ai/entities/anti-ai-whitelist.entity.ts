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

/** AI 防御白名单 */
@Entity('anti_ai_whitelist')
@Index(['novelId'])
@Index(['scope'])
export class AntiAiWhitelist {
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

  /** 白名单匹配模式 */
  @Column({ type: 'text', name: 'pattern' })
  pattern: string;

  /** 为什么加入白名单 */
  @Column({ type: 'text', name: 'reason', nullable: true })
  reason: string;

  /** chapter / character / scene / global */
  @Column({ type: 'varchar', length: 30, name: 'scope' })
  scope: string;

  /** 具体作用域目标 */
  @Column({ type: 'text', name: 'scope_value', nullable: true })
  scopeValue: string;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt: Date;
}
