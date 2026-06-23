import { IsString, IsOptional, IsUUID, IsInt, MaxLength, IsArray } from 'class-validator';
import { ApiPropertyOptional } from '@nestjs/swagger';

export class UpdatePropDto {
  @ApiPropertyOptional({ description: 'Prop name', minLength: 1, maxLength: 200 })
  @IsString() @IsOptional() @MaxLength(200)
  name?: string;

  @ApiPropertyOptional({ description: 'Prop description', maxLength: 4000 })
  @IsString() @IsOptional() @MaxLength(4000)
  description?: string;

  @ApiPropertyOptional({ description: 'JSON array of aliases' })
  @IsArray() @IsOptional()
  aliases?: string[];

  @ApiPropertyOptional({ description: 'Holder character ID', format: 'uuid' })
  @IsUUID() @IsOptional()
  holderCharacterId?: string;

  @ApiPropertyOptional({ description: 'First appearance chapter number' })
  @IsInt() @IsOptional()
  firstChapter?: number;

  @ApiPropertyOptional({ description: 'Is key prop', enum: [0, 1] })
  @IsInt() @IsOptional()
  isKey?: number;
}
