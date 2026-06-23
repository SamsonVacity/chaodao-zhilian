import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, UpdateDateColumn, ManyToOne, JoinColumn } from 'typeorm';
import { Novel } from '../../novels/entities/novel.entity';

@Entity('plot_plot_arcs')
export class PlotArc {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Column({ type: 'uuid', name: 'novel_id' }) novelId: string;
  @ManyToOne(() => Novel, { onDelete: 'CASCADE' }) @JoinColumn({ name: 'novel_id' }) novel: Novel;
  @Column({ type: 'uuid', name: 'user_id' }) userId: string;
  @Column({ type: 'varchar', length: 500 }) name: string;
  @Column({ type: 'varchar', length: 50, default: 'main' }) type: string;
  @Column({ type: 'text', default: '' }) description: string;
  @Column({ type: 'text', default: '' }) phases: string;
  @Column({ type: 'varchar', length: 50, default: 'draft' }) status: string;
  @Column({ type: 'int', default: 0 }) progress: number;
  @Column({ type: 'int', default: 10, name: 'total_beats' }) totalBeats: number;
  @Column({ type: 'int', default: 0, name: 'completed_beats' }) completedBeats: number;
  @Column({ type: 'int', default: 20, name: 'target_chapters' }) targetChapters: number;
  @CreateDateColumn({ name: 'created_at' }) createdAt: Date;
  @UpdateDateColumn({ name: 'updated_at' }) updatedAt: Date;
}
