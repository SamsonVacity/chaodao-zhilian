import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  ManyToOne,
  JoinColumn,
} from 'typeorm';
import { Novel } from '../../novels/entities/novel.entity';
import { User } from '../../users/entities/user.entity';

@Entity('plot_evolutions')
export class Evolution {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid', name: 'user_id' })
  userId: string;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  user: User;

  @Column({ type: 'uuid', name: 'novel_id' })
  novelId: string;

  @ManyToOne(() => Novel, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'novel_id' })
  novel: Novel;

  @Column({ type: 'varchar', length: 255 })
  name: string;

  @Column({ type: 'text', nullable: true })
  description: string;

  @Column({ type: 'varchar', length: 50, default: 'timeline', name: 'branch_type' })
  branchType: string;

  @Column({ type: 'uuid', nullable: true, name: 'parent_branch_id' })
  parentBranchId: string;

  @ManyToOne(() => Evolution, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'parent_branch_id' })
  parentBranch: Evolution;

  @Column({ type: 'uuid', nullable: true, name: 'root_branch_id' })
  rootBranchId: string;

  @ManyToOne(() => Evolution, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'root_branch_id' })
  rootBranch: Evolution;

  @Column({ type: 'boolean', default: false, name: 'is_active' })
  isActive: boolean;

  @Column({ type: 'text', nullable: true, name: 'divergence_point' })
  divergencePoint: string;

  @Column({ type: 'jsonb', default: {}, name: 'branch_snapshot' })
  branchSnapshot: Record<string, any>;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt: Date;
}
