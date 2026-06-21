import {
  Entity,
  Column,
  PrimaryColumn,
  CreateDateColumn,
  UpdateDateColumn,
} from 'typeorm';

@Entity('plot_embedding_config')
export class EmbeddingConfig {
  @PrimaryColumn({ type: 'varchar', length: 100, default: 'default' })
  id: string;

  @Column({ type: 'varchar', length: 50, default: 'local' })
  mode: string;

  @Column({ name: 'api_key', type: 'varchar', length: 1000, default: '' })
  apiKey: string;

  @Column({ name: 'base_url', type: 'varchar', length: 1000, default: '' })
  baseUrl: string;

  @Column({ type: 'varchar', length: 200, default: 'text-embedding-3-small' })
  model: string;

  @Column({ name: 'use_gpu', type: 'integer', default: 1 })
  useGpu: number;

  @Column({ name: 'model_path', type: 'varchar', length: 500, default: 'BAAI/bge-small-zh-v1.5' })
  modelPath: string;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt: Date;
}
