import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, UpdateDateColumn, ManyToOne, JoinColumn } from 'typeorm';
import { Novel } from '../../novels/entities/novel.entity';

@Entity('plot_auto_tasks')
export class AutoTask {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Column({ type: 'uuid', name: 'user_id' }) userId: string;
  @Column({ type: 'uuid', name: 'novel_id' }) novelId: string;
  @ManyToOne(() => Novel, { onDelete: 'CASCADE' }) @JoinColumn({ name: 'novel_id' }) novel: Novel;
  @Column({ type: 'varchar', length: 500 }) name: string;
  @Column({ type: 'varchar', length: 50, default: 'chapter_gen' }) task_type: string;
  @Column({ type: 'varchar', length: 50, default: 'idle' }) status: string;
  @Column({ type: 'varchar', length: 50, nullable: true, name: 'cron_expression' }) cronExpression: string;
  @Column({ type: 'varchar', length: 500, nullable: true, name: 'prompt_node_key' }) promptNodeKey: string;
  @Column({ type: 'int', default: 1, name: 'prompt_version' }) promptVersion: number;
  @Column({ type: 'text', default: '', name: 'task_params' }) taskParams: string;
  @Column({ type: 'varchar', length: 50, default: 'manual' }) trigger: string;
  @Column({ type: 'text', default: '', name: 'last_output' }) lastOutput: string;
  @Column({ type: 'timestamp', nullable: true, name: 'last_run_at' }) lastRunAt: Date;
  @Column({ type: 'timestamp', nullable: true, name: 'next_run_at' }) nextRunAt: Date;
  @Column({ type: 'int', default: 0, name: 'run_count' }) runCount: number;
  @Column({ type: 'int', default: 0, name: 'success_count' }) successCount: number;
  @Column({ type: 'int', default: 0, name: 'fail_count' }) failCount: number;
  @Column({ type: 'boolean', default: true, name: 'is_active' }) isActive: boolean;
  @CreateDateColumn({ name: 'created_at' }) createdAt: Date;
  @UpdateDateColumn({ name: 'updated_at' }) updatedAt: Date;
}
