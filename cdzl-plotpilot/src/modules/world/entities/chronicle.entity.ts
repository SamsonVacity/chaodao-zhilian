import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, ManyToOne, JoinColumn, Index } from 'typeorm';
import { Novel } from '../../novels/entities/novel.entity';
import { User } from '../../users/entities/user.entity';

@Entity('plot_chronicles')
@Index(['novelId', 'chapterNumber'])
export class Chronicle {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Column({ type: 'uuid' }) novelId: string;
  @ManyToOne(() => Novel, { onDelete: 'CASCADE' }) @JoinColumn({ name: 'novelId' }) novel: Novel;

  @Column({ type: 'uuid', name: 'user_id' })
  @Index()
  userId: string;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  user: User;
  @Column({ type: 'varchar', length: 200 }) eventName: string;
  @Column({ type: 'int' }) chapterNumber: number;
  @Column({ type: 'varchar', length: 200, default: '' }) timeline: string;
  @Column({ type: 'text', default: '' }) description: string;
  @Column({ type: 'jsonb', default: [] }) participants: string[];
  @Column({ type: 'varchar', length: 100, default: '' }) significance: string;
  @CreateDateColumn() createdAt: Date;
}
