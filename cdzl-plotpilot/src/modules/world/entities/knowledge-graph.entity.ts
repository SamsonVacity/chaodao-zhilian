import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, UpdateDateColumn, ManyToOne, JoinColumn, Index } from 'typeorm';
import { Novel } from '../../novels/entities/novel.entity';

@Entity('plot_knowledge_graphs')
@Index(['novelId', 'entityId'])
export class KnowledgeGraph {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Column({ type: 'uuid' }) novelId: string;
  @ManyToOne(() => Novel, { onDelete: 'CASCADE' }) @JoinColumn({ name: 'novelId' }) novel: Novel;
  @Column({ type: 'varchar', length: 100 }) entityId: string;
  @Column({ type: 'varchar', length: 50 }) entityType: string;
  @Column({ type: 'varchar', length: 200 }) entityName: string;
  @Column({ type: 'jsonb', default: [] }) relations: Record<string, any>[];
  @Column({ type: 'int', default: 0 }) chapterUpdated: number;
  @CreateDateColumn() createdAt: Date;
  @UpdateDateColumn() updatedAt: Date;
}
