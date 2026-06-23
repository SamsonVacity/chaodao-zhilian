import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class DialogueEntryDto {
  @ApiProperty({ description: 'Unique dialogue identifier' })
  dialogue_id: string;

  @ApiProperty({ description: 'Chapter number where dialogue appears' })
  chapter: number;

  @ApiProperty({ description: 'Character name who speaks' })
  speaker: string;

  @ApiProperty({ description: 'The dialogue content text' })
  content: string;

  @ApiProperty({ description: 'Surrounding context (scene description)' })
  context: string;

  @ApiProperty({ description: 'Tags associated with this dialogue entry' })
  tags: string[];
}
