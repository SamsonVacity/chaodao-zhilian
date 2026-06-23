import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, MaxLength } from 'class-validator';

export class CharacterAnchorDto {
  @ApiProperty({ description: 'Character ID' })
  character_id: string;

  @ApiProperty({ description: 'Character display name' })
  character_name: string;

  @ApiProperty({ description: 'Current mental/emotional state' })
  mental_state: string;

  @ApiProperty({ description: 'Character verbal tics or speech habits' })
  verbal_tic: string;

  @ApiProperty({ description: 'Idle behaviors or mannerisms' })
  idle_behavior: string;
}

export class SaveCharacterAnchorDto {
  @ApiPropertyOptional({ description: 'Current mental/emotional state' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  mental_state?: string;

  @ApiPropertyOptional({ description: 'Character verbal tics or speech habits' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  verbal_tic?: string;

  @ApiPropertyOptional({ description: 'Idle behaviors or mannerisms' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  idle_behavior?: string;
}
