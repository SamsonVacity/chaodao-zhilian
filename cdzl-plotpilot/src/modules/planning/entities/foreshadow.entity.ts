import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, UpdateDateColumn, ManyToOne, JoinColumn } from 'typeorm';
import { Novel } from '../../novels/entities/novel.entity';

@Entity('plot_foreshadows')
export class Foreshadow {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Column({ type: 'uuid', name: 'novel_id' }) novelId: string;
  @ManyToOne(() => Novel, { onDelete: 'CASCADE' }) @JoinColumn({ name: 'novel_id' }) novel: Novel;
  @Column({ type: 'uuid', name: 'user_id' }) userId: string;
  @Column({ type: 'varchar', length: 500 }) title: string;
  @Column({ type: 'text', default: '' }) description: string;
  @Column({ type: 'uuid', name: 'plant_chapter_id' }) plantChapterId: string;
  @Column({ type: 'int', default: 5, name: 'expected_reveal_after' }) expectedRevealAfter: number;
  @Column({ type: 'varchar', length: 500, name: 'plant_chapter_title' }) plantChapterTitle: string;
  @Column({ type: 'uuid', nullable: true, name: 'reveal_chapter_id' }) revealChapterId: string;
  @Column({ type: 'varchar', length: 500, nullable: true, name: 'reveal_chapter_title' }) revealChapterTitle: string;
  @Column({ type: 'varchar', length: 50, default: 'planted' }) status: string;
  @Column({ type: 'varchar', length: 50, default: 'minor' }) severity: string;
  @CreateDateColumn({ name: 'created_at' }) createdAt: Date;
  @UpdateDateColumn({ name: 'updated_at' }) updatedAt: Date;
}
