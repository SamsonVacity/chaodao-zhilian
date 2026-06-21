import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, UpdateDateColumn, ManyToOne, JoinColumn } from 'typeorm';
import { VectorIndex } from './vector-index.entity';

@Entity('plot_vector_documents')
export class VectorDocument {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Column({ type: 'uuid', name: 'user_id' }) userId: string;
  @Column({ type: 'uuid', name: 'index_id' }) indexId: string;
  @ManyToOne(() => VectorIndex, { onDelete: 'CASCADE' }) @JoinColumn({ name: 'index_id' }) index: VectorIndex;
  @Column({ type: 'uuid', nullable: true, name: 'chapter_id' }) chapterId: string;
  @Column({ type: 'varchar', length: 500, nullable: true }) title: string;
  @Column({ type: 'text' }) content: string;
  @Column({ type: 'text', default: '', name: 'metadata_json' }) metadataJson: string;
  @Column({ type: 'int', default: 0, name: 'chunk_index' }) chunkIndex: number;
  @Column({ type: 'int', default: 0, name: 'token_count' }) tokenCount: number;
  @Column({ type: 'varchar', length: 100, nullable: true, name: 'vector_id' }) vectorId: string;
  @Column({ type: 'varchar', length: 50, default: 'pending' }) status: string;
  @CreateDateColumn({ name: 'created_at' }) createdAt: Date;
  @UpdateDateColumn({ name: 'updated_at' }) updatedAt: Date;
}
