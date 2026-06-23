import { ApiProperty } from '@nestjs/swagger';

class LexiconCharacter {
  @ApiProperty({ description: 'Character ID' })
  id: string;

  @ApiProperty({ description: 'Character name' })
  name: string;

  @ApiProperty({ description: 'Character aliases' })
  aliases: string[];
}

class LexiconLocation {
  @ApiProperty({ description: 'Location ID' })
  id: string;

  @ApiProperty({ description: 'Location name' })
  name: string;

  @ApiProperty({ description: 'Location type' })
  location_type: string;

  @ApiProperty({ description: 'Location aliases' })
  aliases: string[];
}

class LexiconProp {
  @ApiProperty({ description: 'Prop ID' })
  id: string;

  @ApiProperty({ description: 'Prop name' })
  name: string;

  @ApiProperty({ description: 'Prop description' })
  description: string;

  @ApiProperty({ description: 'Prop aliases' })
  aliases: string[];

  @ApiProperty({ description: 'Holder character ID', required: false })
  holderCharacterId?: string;

  @ApiProperty({ description: 'First appearance chapter', required: false })
  firstChapter?: number;

  @ApiProperty({ description: 'Is key prop' })
  isKey: number;

  @ApiProperty({ description: 'Created at' })
  createdAt: Date;

  @ApiProperty({ description: 'Updated at' })
  updatedAt: Date;
}

export class EntityLexiconResponseDto {
  @ApiProperty({ description: 'Characters in the novel', type: [LexiconCharacter] })
  characters: LexiconCharacter[];

  @ApiProperty({ description: 'Locations in the novel', type: [LexiconLocation] })
  locations: LexiconLocation[];

  @ApiProperty({ description: 'Props in the novel', type: [LexiconProp] })
  props: LexiconProp[];
}
