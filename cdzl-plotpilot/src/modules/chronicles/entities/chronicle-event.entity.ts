import {
  Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, UpdateDateColumn,
  ManyToOne, JoinColumn,
} from 'typeorm';
import { Novel } from '../../novels/entities/novel.entity';

@Entity('plot_chronicle_events')
export class ChronicleEvent {
  @PrimaryGeneratedColumn('uuid') id: string;

  @Column({ type: 'uuid', name: 'novel_id' }) novelId: string;
  @ManyToOne(() => Novel, { onDelete: 'CASCADE' }) @JoinColumn({ name: 'novel_id' }) novel: Novel;

  @Column({ type: 'int', nullable: true, name: 'chapter_number' }) chapterNumber: number;

  @Column({ type: 'varchar', length: 50, name: 'event_type' }) eventType: string; // plot/character/world/snapshot

  @Column({ type: 'varchar', length: 500 }) title: string;

  @Column({ type: 'text', default: '' }) description: string;

  @Column({ type: 'int', default: 1 }) importance: number; // 1-5

  @Column({ type: 'text', default: '[]', name: 'characters_involved' }) charactersInvolved: string; // JSON array of character IDs

  @Column({ type: 'varchar', length: 500, default: '' }) location: string;

  @Column({ type: 'text', default: '[]' }) tags: string; // JSON array

  @CreateDateColumn({ name: 'created_at' }) createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at' }) updatedAt: Date;
}
