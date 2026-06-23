import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  ManyToOne,
  JoinColumn,
  Index,
} from 'typeorm';
import { Novel } from '../../novels/entities/novel.entity';
import { Prop } from './prop.entity';
import { Character } from '../../bible/entities/character.entity';
import { Location } from '../../bible/entities/location.entity';
import { Chapter } from '../../chapters/entities/chapter.entity';
import { User } from '../../users/entities/user.entity';

@Entity('plot_prop_events')
export class PropEvent {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid', name: 'prop_id' })
  propId: string;

  @ManyToOne(() => Prop, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'prop_id' })
  prop: Prop;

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

  @Column({ type: 'uuid', nullable: true, name: 'chapter_id' })
  chapterId: string;

  @ManyToOne(() => Chapter, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'chapter_id' })
  chapter: Chapter;

  @Column({ type: 'varchar', length: 50, name: 'event_type' })
  eventType: string;

  @Column({ type: 'text', nullable: true })
  description: string;

  @Column({ type: 'uuid', nullable: true, name: 'from_character_id' })
  fromCharacterId: string;

  @ManyToOne(() => Character, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'from_character_id' })
  fromCharacter: Character;

  @Column({ type: 'uuid', nullable: true, name: 'to_character_id' })
  toCharacterId: string;

  @ManyToOne(() => Character, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'to_character_id' })
  toCharacter: Character;

  @Column({ type: 'uuid', nullable: true, name: 'from_location_id' })
  fromLocationId: string;

  @ManyToOne(() => Location, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'from_location_id' })
  fromLocation: Location;

  @Column({ type: 'uuid', nullable: true, name: 'to_location_id' })
  toLocationId: string;

  @ManyToOne(() => Location, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'to_location_id' })
  toLocation: Location;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;
}
