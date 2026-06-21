import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  ManyToOne,
  JoinColumn,
} from 'typeorm';
import { Character } from './character.entity';

@Entity('plot_character_relations')
export class CharacterRelation {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid', name: 'character_id' })
  characterId: string;

  @ManyToOne(() => Character, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'character_id' })
  character: Character;

  @Column({ type: 'uuid', name: 'target_character_id' })
  targetCharacterId: string;

  @Column({ type: 'varchar', length: 200, name: 'target_name' })
  targetName: string;

  @Column({ type: 'varchar', length: 100, name: 'relation_type' })
  relationType: string;

  @Column({ type: 'text', nullable: true })
  description: string;

  @Column({ type: 'int', default: 50 })
  intimacy: number;

  @Column({ type: 'uuid', name: 'user_id' })
  userId: string;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt: Date;
}
