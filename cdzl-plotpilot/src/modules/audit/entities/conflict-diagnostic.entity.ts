import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, ManyToOne, JoinColumn, Index } from 'typeorm';
import { Novel } from '../../novels/entities/novel.entity';

@Entity('plot_conflict_diagnostics')
@Index(['novelId', 'chapterNumber'], { unique: true })
export class ConflictDiagnostic {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Column({ type: 'uuid' }) novelId: string;
  @ManyToOne(() => Novel, { onDelete: 'CASCADE' }) @JoinColumn({ name: 'novelId' }) novel: Novel;
  @Column({ type: 'int' }) chapterNumber: number;
  @Column({ type: 'jsonb', default: [] }) conflicts: Record<string, any>[];
  @Column({ type: 'float', default: 0 }) resolutionQuality: number;
  @Column({ type: 'float', default: 0 }) tensionScore: number;
  @CreateDateColumn() createdAt: Date;
}
