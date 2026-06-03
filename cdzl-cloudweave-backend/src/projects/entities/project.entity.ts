import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
} from 'typeorm';

@Entity('cw_projects')
export class Project {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  userId: string;

  @Column({ type: 'varchar', length: 500 })
  title: string;

  @Column({ type: 'text', nullable: true })
  description: string;

  @Column({ type: 'varchar', length: 100, nullable: true })
  genre: string;

  @Column({ type: 'int', default: 100000 })
  targetWords: number;

  @Column({ type: 'varchar', length: 20, default: 'draft' })
  status: string;

  @Column({ type: 'varchar', length: 20, nullable: true })
  pipelineStatus: string;

  @Column({ type: 'varchar', length: 30, nullable: true })
  pipelineStage: string;

  @Column({ type: 'jsonb', default: () => "'{}'" })
  pipelineProgress: Record<string, number>;

  @Column({ type: 'jsonb', default: () => "'{}'" })
  config: Record<string, any>;

  @Column({ type: 'jsonb', nullable: true })
  agentModelConfig: Record<string, string> | null;

  @Column({ type: 'varchar', length: 500, nullable: true })
  storagePath: string;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
