import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsString, IsOptional, IsArray, MaxLength, IsIn } from 'class-validator';

export class CreateWorldSettingDto {
  @ApiPropertyOptional({ description: '分类', example: 'geography', enum: ['geography', 'history', 'magic', 'technology', 'culture'] })
  @IsOptional()
  @IsString()
  @IsIn(['geography', 'history', 'magic', 'technology', 'culture'])
  category?: string;

  @ApiProperty({ description: '设定名称', example: '天玄大陆' })
  @IsString()
  @MaxLength(300)
  name: string;

  @ApiProperty({ description: '设定描述', example: '一个充满灵气的修炼大陆' })
  @IsString()
  description: string;

  @ApiPropertyOptional({ description: '关联人物 ID 列表' })
  @IsOptional()
  @IsArray()
  relatedCharacterIds?: string[];

  @ApiPropertyOptional({ description: '关联章节 ID 列表' })
  @IsOptional()
  @IsArray()
  relatedChapterIds?: string[];
}
