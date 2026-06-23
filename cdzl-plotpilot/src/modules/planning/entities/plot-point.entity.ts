import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, UpdateDateColumn, ManyToOne, JoinColumn } from 'typeorm';
import { Novel } from '../../novels/entities/novel.entity';
import { User } from '../../users/entities/user.entity';

@Entity('plot_plot_points')
export class PlotPoint {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Column({ type: 'uuid', name: 'user_id' }) userId: string;
  @ManyToOne(() => User, { onDelete: 'CASCADE' }) @JoinColumn({ name: 'user_id' }) user: User;
  @Column({ type: 'uuid', name: 'novel_id' }) novelId: string;
  @ManyToOne(() => Novel, { onDelete: 'CASCADE' }) @JoinColumn({ name: 'novel_id' }) novel: Novel;
  @Column({ type: 'uuid', nullable: true, name: 'storyline_id' }) storylineId: string;
  @Column({ type: 'uuid', nullable: true, name: 'chapter_id' }) chapterId: string;
  @Column({ type: 'varchar', length: 500 }) title: string;
  @Column({ type: 'text', default: '' }) description: string;
  @Column({ type: 'varchar', length: 50, default: 'event' }) type: string;
  @Column({ type: 'varchar', length: 50, default: 'draft' }) status: string;
  @Column({ type: 'int', default: 0, name: 'sort_order' }) sortOrder: number;
  @CreateDateColumn({ name: 'created_at' }) createdAt: Date;
  @UpdateDateColumn({ name: 'updated_at' }) updatedAt: Date;
}
