import { Entity, Column, PrimaryColumn, ManyToOne, JoinColumn, Index } from 'typeorm';
import { User } from '../../users/entities/user.entity';

@Entity('plot_variable_registry')
export class VariableRegistry {
  @PrimaryColumn({ type: 'varchar', length: 200 })
  name: string;

  @Column({ type: 'uuid', name: 'user_id' })
  @Index()
  userId: string;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  user: User;

  @Column({ name: 'display_name', type: 'varchar', length: 500, default: '' })
  displayName: string;

  @Column({ type: 'varchar', length: 50, default: 'string' })
  type: string;

  @Column({ type: 'varchar', length: 50, default: 'chapter' })
  scope: string;

  @Column({ name: 'is_required', type: 'integer', default: 0 })
  isRequired: number;

  @Column({ name: 'default_value', type: 'text', nullable: true })
  defaultValue: string;

  @Column({ type: 'text', default: '' })
  description: string;

  @Column({ type: 'varchar', length: 500, default: '' })
  source: string;

  @Column({ name: 'enum_values', type: 'text', default: '[]' })
  enumValues: string;
}
