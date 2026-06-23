import {
  Entity,
  Column,
  PrimaryGeneratedColumn,
  CreateDateColumn,
  ManyToOne,
  JoinColumn,
  Index,
} from 'typeorm';
import { PromptNode } from './prompt-node.entity';
import { User } from '../../users/entities/user.entity';

@Entity('plot_prompt_versions')
export class PromptVersion {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid', name: 'user_id' })
  @Index()
  userId: string;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  user: User;

  @Column({ name: 'node_id', type: 'uuid' })
  @Index()
  nodeId: string;

  @ManyToOne(() => PromptNode, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'node_id' })
  node: PromptNode;

  @Column({ name: 'version_number', type: 'integer' })
  versionNumber: number;

  @Column({ name: 'system_prompt', type: 'text', default: '' })
  systemPrompt: string;

  @Column({ name: 'user_template', type: 'text', default: '' })
  userTemplate: string;

  @Column({ name: 'change_summary', type: 'text', default: '' })
  changeSummary: string;

  @Column({ name: 'created_by', type: 'varchar', length: 100, default: 'system' })
  createdBy: string;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;
}
