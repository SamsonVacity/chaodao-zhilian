import {
  Entity,
  Column,
  UpdateDateColumn,
} from 'typeorm';

@Entity('chapter_entity_mentions')
export class ChapterEntityMention {
  @Column({ type: 'text', name: 'novel_id', primary: true })
  novelId: string;

  @Column({ type: 'int', name: 'chapter_number', primary: true })
  chapterNumber: number;

  @Column({ type: 'text', name: 'entity_kind', primary: true })
  entityKind: string;

  @Column({ type: 'text', name: 'entity_id', primary: true })
  entityId: string;

  @Column({ type: 'text', name: 'display_label' })
  displayLabel: string;

  @Column({ type: 'int', name: 'mention_count', default: 1 })
  mentionCount: number;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt: Date;
}
