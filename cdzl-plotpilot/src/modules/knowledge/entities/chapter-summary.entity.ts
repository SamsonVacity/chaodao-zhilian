import {
  Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, UpdateDateColumn,
  ManyToOne, JoinColumn,
} from 'typeorm';
import { Novel } from '../../novels/entities/novel.entity';

@Entity('plot_chapter_summaries')
export class ChapterSummary {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Column({ type: 'uuid', name: 'novel_id' }) novelId: string;
  @ManyToOne(() => Novel, { onDelete: 'CASCADE' }) @JoinColumn({ name: 'novel_id' }) novel: Novel;
  @Column({ type: 'uuid', name: 'chapter_id' }) chapterId: string;
  @Column({ type: 'varchar', length: 500, name: 'chapter_title' }) chapterTitle: string;
  @Column({ type: 'int', name: 'chapter_number' }) chapterNumber: number;
  @Column({ type: 'text', default: '' }) summary: string;
  @Column({ type: 'text', name: 'key_events', default: '' }) keyEvents: string;
  @Column({ type: 'text', name: 'character_appearances', default: '' }) characterAppearances: string;
  @CreateDateColumn({ name: 'created_at' }) createdAt: Date;
  @UpdateDateColumn({ name: 'updated_at' }) updatedAt: Date;
}
