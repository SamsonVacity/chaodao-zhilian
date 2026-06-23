import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  ManyToOne,
  JoinColumn,
  Index,
} from 'typeorm';
import { Novel } from '../../novels/entities/novel.entity';
import { Character } from '../../bible/entities/character.entity';
import { Location } from '../../bible/entities/location.entity';
import { Chapter } from '../../chapters/entities/chapter.entity';
import { User } from '../../users/entities/user.entity';

@Entity('plot_props')
export class Prop {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid', name: 'novel_id' })
  novelId: string;

  @Column({ type: 'uuid', name: 'user_id' })
  @Index()
  userId: string;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  user: User;

  @ManyToOne(() => Novel, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'novel_id' })
  novel: Novel;

  @Column({ type: 'varchar', length: 255 })
  name: string;

  @Column({ type: 'varchar', length: 50, default: 'object', name: 'prop_type' })
  propType: string;

  @Column({ type: 'text', nullable: true })
  description: string;

  @Column({ type: 'text', nullable: true })
  significance: string;

  @Column({ type: 'uuid', nullable: true, name: 'owner_character_id' })
  ownerCharacterId: string;

  @ManyToOne(() => Character, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'owner_character_id' })
  ownerCharacter: Character;

  @Column({ type: 'uuid', nullable: true, name: 'current_location_id' })
  currentLocationId: string;

  @ManyToOne(() => Location, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'current_location_id' })
  currentLocation: Location;

  @Column({ type: 'varchar', length: 50, default: 'available' })
  status: string;

  @Column({ type: 'uuid', nullable: true, name: 'first_appearance_chapter_id' })
  firstAppearanceChapterId: string;

  @ManyToOne(() => Chapter, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'first_appearance_chapter_id' })
  firstAppearanceChapter: Chapter;

  @Column({ type: 'jsonb', default: {} })
  properties: Record<string, any>;

  @Column({ type: 'jsonb', default: [] })
  history: any[];

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt: Date;
}
