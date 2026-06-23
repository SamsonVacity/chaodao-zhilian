import {
  Entity,
  Column,
  PrimaryGeneratedColumn,
  CreateDateColumn,
  UpdateDateColumn,
  Index,
  ManyToOne,
  JoinColumn,
} from 'typeorm';
import { User } from '../../users/entities/user.entity';

@Entity('plot_llm_profiles')
export class LlmProfile {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid', name: 'user_id' })
  @Index()
  userId: string;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  user: User;

  @Column({ type: 'varchar', length: 200, default: '' })
  name: string;

  @Column({ name: 'preset_key', type: 'varchar', length: 200, default: 'custom-openai-compatible' })
  presetKey: string;

  @Column({ type: 'varchar', length: 50, default: 'openai' })
  protocol: string;

  @Column({ name: 'base_url', type: 'varchar', length: 1000, default: '' })
  baseUrl: string;

  @Column({ name: 'api_key', type: 'varchar', length: 1000, default: '' })
  apiKey: string;

  @Column({ type: 'varchar', length: 200, default: '' })
  model: string;

  @Column({ type: 'double precision', default: 0.7 })
  temperature: number;

  @Column({ name: 'max_tokens', type: 'integer', default: 120000 })
  maxTokens: number;

  @Column({ name: 'timeout_seconds', type: 'integer', default: 300 })
  timeoutSeconds: number;

  @Column({ name: 'extra_headers', type: 'text', default: '{}' })
  extraHeaders: string;

  @Column({ name: 'extra_query', type: 'text', default: '{}' })
  extraQuery: string;

  @Column({ name: 'extra_body', type: 'text', default: '{}' })
  extraBody: string;

  @Column({ type: 'text', default: '' })
  notes: string;

  @Column({ name: 'use_legacy_chat_completions', type: 'integer', default: 0 })
  useLegacyChatCompletions: number;

  @Column({ name: 'sort_order', type: 'integer', default: 0 })
  @Index()
  sortOrder: number;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt: Date;
}
