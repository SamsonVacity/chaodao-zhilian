import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsString, IsOptional, IsArray, MaxLength, IsIn } from 'class-validator';

export class UpdateWorldSettingDto {
  @ApiPropertyOptional({ description: '分类', enum: ['geography', 'history', 'magic', 'technology', 'culture'] })
  @IsOptional()
  @IsString()
  @IsIn(['geography', 'history', 'magic', 'technology', 'culture'])
  category?: string;

  @ApiPropertyOptional({ description: '设定名称' })
  @IsOptional()
  @IsString()
  @MaxLength(300)
  name?: string;

  @ApiPropertyOptional({ description: '设定描述' })
  @IsOptional()
  @IsString()
  description?: string;

  @ApiPropertyOptional({ description: '关联人物 ID 列表' })
  @IsOptional()
  @IsArray()
  relatedCharacterIds?: string[];

  @ApiPropertyOptional({ description: '关联章节 ID 列表' })
  @IsOptional()
  @IsArray()
  relatedChapterIds?: string[];
}
