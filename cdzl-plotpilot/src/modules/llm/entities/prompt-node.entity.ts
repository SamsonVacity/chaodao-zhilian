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
import { PromptTemplate } from './prompt-template.entity';
import { User } from '../../users/entities/user.entity';

@Entity('plot_prompt_nodes')
export class PromptNode {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid', name: 'user_id' })
  @Index()
  userId: string;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  user: User;

  @Column({ name: 'template_id', type: 'uuid' })
  @Index()
  templateId: string;

  @ManyToOne(() => PromptTemplate, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'template_id' })
  template: PromptTemplate;

  @Column({ name: 'node_key', type: 'varchar', length: 200 })
  nodeKey: string;

  @Column({ type: 'varchar', length: 500 })
  name: string;

  @Column({ type: 'text', default: '' })
  description: string;

  @Column({ type: 'varchar', length: 100, default: 'generation' })
  category: string;

  @Column({ type: 'varchar', length: 500, default: '' })
  source: string;

  @Column({ name: 'output_format', type: 'varchar', length: 50, default: 'text' })
  outputFormat: string;

  @Column({ name: 'contract_module', type: 'varchar', length: 200, nullable: true })
  contractModule: string;

  @Column({ name: 'contract_model', type: 'varchar', length: 200, nullable: true })
  contractModel: string;

  @Column({ type: 'text', default: '[]' })
  tags: string;

  @Column({ type: 'text', default: '[]' })
  variables: string;

  @Column({ name: 'system_file', type: 'varchar', length: 500, nullable: true })
  systemFile: string;

  @Column({ name: 'is_builtin', type: 'integer', default: 0 })
  isBuiltin: number;

  @Column({ name: 'sort_order', type: 'integer', default: 0 })
  sortOrder: number;

  @Column({ name: 'active_version_id', type: 'uuid', nullable: true })
  activeVersionId: string;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt: Date;
}
