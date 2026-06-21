import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, ManyToOne, JoinColumn } from 'typeorm';
import { AutoTask } from './auto-task.entity';

@Entity('plot_auto_run_logs')
export class AutoRunLog {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Column({ type: 'uuid', name: 'user_id' }) userId: string;
  @Column({ type: 'uuid', name: 'task_id' }) taskId: string;
  @ManyToOne(() => AutoTask, { onDelete: 'CASCADE' }) @JoinColumn({ name: 'task_id' }) task: AutoTask;
  @Column({ type: 'varchar', length: 50 }) status: string;
  @Column({ type: 'varchar', length: 50, default: 'manual' }) trigger: string;
  @Column({ type: 'text', default: '', name: 'input_params' }) inputParams: string;
  @Column({ type: 'text', default: '', name: 'output_text' }) outputText: string;
  @Column({ type: 'int', default: 0, name: 'token_usage' }) tokenUsage: number;
  @Column({ type: 'double precision', default: 0, name: 'cost_estimate' }) costEstimate: number;
  @Column({ type: 'int', default: 0, name: 'duration_ms' }) durationMs: number;
  @Column({ type: 'text', default: '', name: 'error_message' }) errorMessage: string;
  @CreateDateColumn({ name: 'created_at' }) createdAt: Date;
}
