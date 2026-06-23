import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, UpdateDateColumn, ManyToOne, JoinColumn, Index } from 'typeorm';
import { Novel } from '../../novels/entities/novel.entity';
import { User } from '../../users/entities/user.entity';

@Entity('plot_character_casts')
@Index(['novelId', 'characterId'])
export class CharacterCast {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Column({ type: 'uuid' }) novelId: string;
  @ManyToOne(() => Novel, { onDelete: 'CASCADE' }) @JoinColumn({ name: 'novelId' }) novel: Novel;

  @Column({ type: 'uuid', name: 'user_id' })
  @Index()
  userId: string;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  user: User;
  @Column({ type: 'varchar', length: 100 }) characterId: string;
  @Column({ type: 'varchar', length: 200 }) characterName: string;
  @Column({ type: 'varchar', length: 50, default: 'SUPPORTING' }) role: string;
  @Column({ type: 'varchar', length: 100, default: '' }) archetype: string;
  @Column({ type: 'text', default: '' }) introduction: string;
  @Column({ type: 'jsonb', default: {} }) arc: Record<string, any>;
  @Column({ type: 'jsonb', default: {} }) traits: Record<string, any>;
  @Column({ type: 'varchar', length: 50, default: 'ACTIVE' }) status: string;
  @CreateDateColumn() createdAt: Date;
  @UpdateDateColumn() updatedAt: Date;
}
