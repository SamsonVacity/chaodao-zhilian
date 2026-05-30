import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsString, IsOptional, IsArray, MaxLength, IsIn } from 'class-validator';

export class UpdateCharacterDto {
  @ApiPropertyOptional({ description: '人物名称' })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  name?: string;

  @ApiPropertyOptional({ description: '角色定位', enum: ['protagonist', 'antagonist', 'supporting', 'minor'] })
  @IsOptional()
  @IsString()
  @IsIn(['protagonist', 'antagonist', 'supporting', 'minor'])
  role?: string;

  @ApiPropertyOptional({ description: '人物简介' })
  @IsOptional()
  @IsString()
  description?: string;

  @ApiPropertyOptional({ description: '性格特征' })
  @IsOptional()
  personality?: Record<string, any>;

  @ApiPropertyOptional({ description: '背景故事' })
  @IsOptional()
  @IsString()
  background?: string;

  @ApiPropertyOptional({ description: '人物关系' })
  @IsOptional()
  @IsArray()
  relationships?: any[];

  @ApiPropertyOptional({ description: '人物弧光摘要' })
  @IsOptional()
  @IsString()
  arcSummary?: string;

  @ApiPropertyOptional({ description: '出场章节列表' })
  @IsOptional()
  @IsArray()
  chapterAppearances?: number[];
}
