import { IsString, IsUUID, IsOptional } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class CreateRelationDto {
  @ApiProperty({ description: '源人物 ID' })
  @IsUUID()
  fromId: string;

  @ApiProperty({ description: '目标人物 ID' })
  @IsUUID()
  toId: string;

  @ApiProperty({ description: '关系类型', example: '师徒' })
  @IsString()
  relation: string;

  @ApiProperty({ description: '关系描述', required: false })
  @IsOptional()
  @IsString()
  description?: string;
}
