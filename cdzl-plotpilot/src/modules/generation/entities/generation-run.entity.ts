import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, UpdateDateColumn, ManyToOne, JoinColumn } from 'typeorm';
import { Novel } from '../../novels/entities/novel.entity';

@Entity('plot_generation_runs')
export class GenerationRun {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Column({ type: 'uuid', name: 'user_id' }) userId: string;
  @Column({ type: 'uuid', name: 'novel_id' }) novelId: string;
  @ManyToOne(() => Novel, { onDelete: 'CASCADE' }) @JoinColumn({ name: 'novel_id' }) novel: Novel;
  @Column({ type: 'uuid', nullable: true, name: 'chapter_id' }) chapterId: string;
  @Column({ type: 'varchar', length: 500, nullable: true, name: 'chapter_title' }) chapterTitle: string;
  @Column({ type: 'varchar', length: 50, name: 'run_type' }) runType: string;
  @Column({ type: 'varchar', length: 50, default: 'pending' }) status: string;
  @Column({ type: 'varchar', length: 200, nullable: true, name: 'prompt_node_key' }) promptNodeKey: string;
  @Column({ type: 'int', default: 1, name: 'prompt_version' }) promptVersion: number;
  @Column({ type: 'text', default: '', name: 'input_params' }) inputParams: string;
  @Column({ type: 'text', default: '', name: 'output_text' }) outputText: string;
  @Column({ type: 'int', default: 0, name: 'token_usage' }) tokenUsage: number;
  @Column({ type: 'double precision', default: 0, name: 'cost_estimate' }) costEstimate: number;
  @Column({ type: 'int', default: 0, name: 'duration_ms' }) durationMs: number;
  @Column({ type: 'text', default: '', name: 'error_message' }) errorMessage: string;
  @CreateDateColumn({ name: 'created_at' }) createdAt: Date;
  @UpdateDateColumn({ name: 'updated_at' }) updatedAt: Date;
}
