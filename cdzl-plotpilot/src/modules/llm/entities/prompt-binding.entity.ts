import {
  Entity,
  Column,
  PrimaryGeneratedColumn,
  CreateDateColumn,
  UpdateDateColumn,
  ManyToOne,
  JoinColumn,
  Index,
} from 'typeorm';
import { PromptWorkflow } from './prompt-workflow.entity';
import { User } from '../../users/entities/user.entity';

@Entity('plot_prompt_bindings')
export class PromptBinding {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid', name: 'user_id' })
  @Index()
  userId: string;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  user: User;

  @Column({ name: 'workflow_id', type: 'uuid' })
  @Index()
  workflowId: string;

  @ManyToOne(() => PromptWorkflow, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'workflow_id' })
  workflow: PromptWorkflow;

  @Column({ name: 'node_key', type: 'varchar', length: 200 })
  @Index()
  nodeKey: string;

  @Column({ type: 'varchar', length: 100, default: 'system_main' })
  slot: string;

  @Column({ type: 'integer', default: 50 })
  priority: number;

  @Column({ name: 'is_required', type: 'integer', default: 0 })
  isRequired: number;

  @Column({ type: 'integer', default: 1 })
  enabled: number;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt: Date;
}
