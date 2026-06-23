import { ApiProperty } from '@nestjs/swagger';

export class ChapterMentionDto {
  @ApiProperty({ description: 'Novel ID' })
  novelId: string;

  @ApiProperty({ description: 'Chapter number' })
  chapterNumber: number;

  @ApiProperty({ description: 'Entity kind: char, loc, faction, prop' })
  entityKind: string;

  @ApiProperty({ description: 'Entity ID' })
  entityId: string;

  @ApiProperty({ description: 'Display label for the entity' })
  displayLabel: string;

  @ApiProperty({ description: 'Number of mentions in the chapter' })
  mentionCount: number;

  @ApiProperty({ description: 'Last updated timestamp' })
  updatedAt: Date;
}

export class ReindexMentionsDto {
  @ApiProperty({ description: 'Chapter content text to parse for entity mentions' })
  content: string;
}
