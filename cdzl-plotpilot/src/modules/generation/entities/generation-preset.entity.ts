import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, UpdateDateColumn, ManyToOne, JoinColumn } from 'typeorm';
import { Novel } from '../../novels/entities/novel.entity';

@Entity('plot_generation_presets')
export class GenerationPreset {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Column({ type: 'uuid', name: 'user_id' }) userId: string;
  @Column({ type: 'uuid', name: 'novel_id' }) novelId: string;
  @ManyToOne(() => Novel, { onDelete: 'CASCADE' }) @JoinColumn({ name: 'novel_id' }) novel: Novel;
  @Column({ type: 'varchar', length: 200 }) name: string;
  @Column({ type: 'varchar', length: 500, default: '' }) description: string;
  @Column({ type: 'varchar', length: 100, default: 'gpt-4' }) model: string;
  @Column({ type: 'double precision', default: 0.7 }) temperature: number;
  @Column({ type: 'int', default: 4096, name: 'max_tokens' }) maxTokens: number;
  @Column({ type: 'varchar', length: 200, nullable: true, name: 'prompt_node_key' }) promptNodeKey: string;
  @Column({ type: 'text', default: '', name: 'extra_params' }) extraParams: string;
  @CreateDateColumn({ name: 'created_at' }) createdAt: Date;
  @UpdateDateColumn({ name: 'updated_at' }) updatedAt: Date;
}
