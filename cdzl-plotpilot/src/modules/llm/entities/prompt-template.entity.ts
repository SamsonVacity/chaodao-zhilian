import {
  Entity,
  Column,
  PrimaryGeneratedColumn,
  CreateDateColumn,
  UpdateDateColumn,
} from 'typeorm';

@Entity('plot_prompt_templates')
export class PromptTemplate {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'varchar', length: 500 })
  name: string;

  @Column({ type: 'text', default: '' })
  description: string;

  @Column({ type: 'varchar', length: 100, default: 'user' })
  category: string;

  @Column({ type: 'varchar', length: 50, default: '1.0.0' })
  version: string;

  @Column({ type: 'varchar', length: 200, default: '' })
  author: string;

  @Column({ type: 'varchar', length: 50, default: '📦' })
  icon: string;

  @Column({ type: 'varchar', length: 50, default: '#6b7280' })
  color: string;

  @Column({ name: 'is_builtin', type: 'integer', default: 0 })
  isBuiltin: number;

  @Column({ type: 'text', default: '{}' })
  metadata: string;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt: Date;
}
