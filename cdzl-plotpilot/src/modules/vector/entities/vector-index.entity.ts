import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, UpdateDateColumn, ManyToOne, JoinColumn } from 'typeorm';
import { Novel } from '../../novels/entities/novel.entity';

@Entity('plot_vector_indices')
export class VectorIndex {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Column({ type: 'uuid', name: 'user_id' }) userId: string;
  @Column({ type: 'uuid', name: 'novel_id' }) novelId: string;
  @ManyToOne(() => Novel, { onDelete: 'CASCADE' }) @JoinColumn({ name: 'novel_id' }) novel: Novel;
  @Column({ type: 'varchar', length: 500 }) name: string;
  @Column({ type: 'varchar', length: 50, default: 'chapter' }) source_type: string;
  @Column({ type: 'varchar', length: 50, default: 'faiss' }) engine: string;
  @Column({ type: 'int', default: 512 }) dimensions: number;
  @Column({ type: 'varchar', length: 500, default: 'BAAI/bge-small-zh-v1.5' }) model: string;
  @Column({ type: 'int', default: 0, name: 'document_count' }) documentCount: number;
  @Column({ type: 'boolean', default: true, name: 'is_active' }) isActive: boolean;
  @CreateDateColumn({ name: 'created_at' }) createdAt: Date;
  @UpdateDateColumn({ name: 'updated_at' }) updatedAt: Date;
}
