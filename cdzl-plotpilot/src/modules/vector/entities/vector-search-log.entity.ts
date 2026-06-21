import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn } from 'typeorm';

@Entity('plot_vector_search_logs')
export class VectorSearchLog {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Column({ type: 'uuid', name: 'user_id' }) userId: string;
  @Column({ type: 'uuid', name: 'index_id' }) indexId: string;
  @Column({ type: 'text' }) query: string;
  @Column({ type: 'int', default: 5, name: 'top_k' }) topK: number;
  @Column({ type: 'text', default: '', name: 'result_ids' }) resultIds: string;
  @Column({ type: 'double precision', default: 0, name: 'max_score' }) maxScore: number;
  @Column({ type: 'int', default: 0, name: 'duration_ms' }) durationMs: number;
  @CreateDateColumn({ name: 'created_at' }) createdAt: Date;
}
