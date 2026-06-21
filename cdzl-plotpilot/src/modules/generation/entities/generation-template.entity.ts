import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, UpdateDateColumn, ManyToOne, JoinColumn } from 'typeorm';
import { Novel } from '../../novels/entities/novel.entity';

@Entity('plot_generation_templates')
export class GenerationTemplate {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Column({ type: 'uuid', name: 'user_id' }) userId: string;
  @Column({ type: 'uuid', name: 'novel_id' }) novelId: string;
  @ManyToOne(() => Novel, { onDelete: 'CASCADE' }) @JoinColumn({ name: 'novel_id' }) novel: Novel;
  @Column({ type: 'varchar', length: 200 }) name: string;
  @Column({ type: 'varchar', length: 500, default: '' }) description: string;
  @Column({ type: 'varchar', length: 100, default: 'general' }) category: string;
  @Column({ type: 'text', default: '', name: 'system_prompt' }) systemPrompt: string;
  @Column({ type: 'text', default: '', name: 'user_template' }) userTemplate: string;
  @Column({ type: 'text', default: '' }) variables: string;
  @CreateDateColumn({ name: 'created_at' }) createdAt: Date;
  @UpdateDateColumn({ name: 'updated_at' }) updatedAt: Date;
}
