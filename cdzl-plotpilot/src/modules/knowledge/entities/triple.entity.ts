import {
  Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, UpdateDateColumn,
  ManyToOne, JoinColumn,
} from 'typeorm';
import { Novel } from '../../novels/entities/novel.entity';

@Entity('plot_triples')
export class Triple {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Column({ type: 'uuid', name: 'novel_id' }) novelId: string;
  @ManyToOne(() => Novel, { onDelete: 'CASCADE' }) @JoinColumn({ name: 'novel_id' }) novel: Novel;
  @Column({ type: 'uuid', name: 'user_id' }) userId: string;
  @Column({ type: 'varchar', length: 500 }) subject: string;
  @Column({ type: 'varchar', length: 500 }) predicate: string;
  @Column({ type: 'varchar', length: 500 }) object: string;
  @Column({ type: 'double precision', default: 1.0 }) confidence: number;
  @Column({ type: 'varchar', length: 200, default: '' }) source: string;
  @Column({ type: 'varchar', length: 50, default: 'active' }) status: string;
  @CreateDateColumn({ name: 'created_at' }) createdAt: Date;
  @UpdateDateColumn({ name: 'updated_at' }) updatedAt: Date;
}
