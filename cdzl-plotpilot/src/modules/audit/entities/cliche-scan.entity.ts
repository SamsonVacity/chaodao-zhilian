import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, ManyToOne, JoinColumn, Index } from 'typeorm';
import { Novel } from '../../novels/entities/novel.entity';

@Entity('plot_cliche_scans')
@Index(['novelId', 'chapterNumber'], { unique: true })
export class ClicheScan {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Column({ type: 'uuid' }) novelId: string;
  @ManyToOne(() => Novel, { onDelete: 'CASCADE' }) @JoinColumn({ name: 'novelId' }) novel: Novel;
  @Column({ type: 'int' }) chapterNumber: number;
  @Column({ type: 'jsonb', default: [] }) cliches: Record<string, any>[];
  @Column({ type: 'varchar', length: 50, default: 'low' }) clicheDensity: string;
  @CreateDateColumn() createdAt: Date;
}
