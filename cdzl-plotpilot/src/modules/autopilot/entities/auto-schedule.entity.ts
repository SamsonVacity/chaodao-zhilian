import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, UpdateDateColumn, ManyToOne, JoinColumn } from 'typeorm';
import { Novel } from '../../novels/entities/novel.entity';

@Entity('plot_auto_schedules')
export class AutoSchedule {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Column({ type: 'uuid', name: 'user_id' }) userId: string;
  @Column({ type: 'uuid', name: 'novel_id' }) novelId: string;
  @ManyToOne(() => Novel, { onDelete: 'CASCADE' }) @JoinColumn({ name: 'novel_id' }) novel: Novel;
  @Column({ type: 'varchar', length: 500 }) name: string;
  @Column({ type: 'varchar', length: 100, name: 'cron_expression' }) cronExpression: string;
  @Column({ type: 'varchar', length: 50, default: 'chapter_gen' }) task_type: string;
  @Column({ type: 'text', default: '', name: 'task_params' }) taskParams: string;
  @Column({ type: 'boolean', default: true, name: 'is_active' }) isActive: boolean;
  @Column({ type: 'timestamp', nullable: true, name: 'last_run_at' }) lastRunAt: Date;
  @Column({ type: 'timestamp', nullable: true, name: 'next_run_at' }) nextRunAt: Date;
  @CreateDateColumn({ name: 'created_at' }) createdAt: Date;
  @UpdateDateColumn({ name: 'updated_at' }) updatedAt: Date;
}
