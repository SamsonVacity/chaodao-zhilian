import {
  Entity,
  PrimaryColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  ManyToOne,
  JoinColumn,
  Index,
} from 'typeorm';
import { Novel } from '../../novels/entities/novel.entity';
import { Character } from '../../bible/entities/character.entity';
import { User } from '../../users/entities/user.entity';

@Entity('bible_props')
export class BibleProp {
  @PrimaryColumn({ type: 'text' })
  id: string;

  @Column({ type: 'text', name: 'novel_id' })
  novelId: string;

  @ManyToOne(() => Novel, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'novel_id' })
  novel: Novel;

  @Column({ type: 'uuid', name: 'user_id' })
  @Index()
  userId: string;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  user: User;

  @Column({ type: 'text' })
  name: string;

  @Column({ type: 'text', nullable: true })
  description: string;

  @Column({ type: 'text', name: 'aliases_json' })
  aliasesJson: string;

  @Column({ type: 'text', nullable: true, name: 'holder_character_id' })
  holderCharacterId: string;

  @ManyToOne(() => Character, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'holder_character_id' })
  holderCharacter: Character;

  @Column({ type: 'int', nullable: true, name: 'first_chapter' })
  firstChapter: number;

  @Column({ type: 'int', nullable: true, name: 'is_key' })
  isKey: number;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt: Date;
}
