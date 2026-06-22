import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, ManyToOne, JoinColumn, Index } from 'typeorm';
import { Novel } from '../../novels/entities/novel.entity';

@Entity('plot_audit_reports')
@Index(['novelId', 'chapterNumber'])
export class AuditReport {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Column({ type: 'uuid' }) novelId: string;
  @ManyToOne(() => Novel, { onDelete: 'CASCADE' }) @JoinColumn({ name: 'novelId' }) novel: Novel;
  @Column({ type: 'int' }) chapterNumber: number;
  @Column({ type: 'varchar', length: 50, default: 'FULL' }) auditType: string;
  @Column({ type: 'float', default: 0 }) score: number;
  @Column({ type: 'jsonb', default: {} }) issues: Record<string, any>;
  @Column({ type: 'jsonb', default: [] }) suggestions: string[];
  @CreateDateColumn() createdAt: Date;
}
