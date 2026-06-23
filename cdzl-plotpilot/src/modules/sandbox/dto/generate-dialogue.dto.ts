import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsNotEmpty, IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';

export class GenerateDialogueRequestDto {
  @ApiProperty({ description: 'Novel ID' })
  @IsUUID()
  @IsNotEmpty()
  novel_id: string;

  @ApiProperty({ description: 'Character ID to generate dialogue for' })
  @IsUUID()
  @IsNotEmpty()
  character_id: string;

  @ApiProperty({ description: 'Scene description prompt' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(4000)
  scene_prompt: string;

  @ApiPropertyOptional({ description: 'Override mental state' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  mental_state?: string;

  @ApiPropertyOptional({ description: 'Override verbal tic' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  verbal_tic?: string;

  @ApiPropertyOptional({ description: 'Override idle behavior' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  idle_behavior?: string;
}

export class GenerateDialogueResponseDto {
  @ApiProperty({ description: 'Generated dialogue text' })
  dialogue: string;

  @ApiProperty({ description: 'Character name who spoke' })
  character_name: string;
}
