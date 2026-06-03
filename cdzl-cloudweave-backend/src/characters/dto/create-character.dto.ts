import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsString, IsOptional, IsArray, MaxLength, IsIn } from 'class-validator';

export class CreateCharacterDto {
  @ApiProperty({ description: '人物名称', example: '林逸' })
  @IsString()
  @MaxLength(200)
  name: string;

  @ApiPropertyOptional({ description: '角色定位', example: 'protagonist', enum: ['protagonist', 'antagonist', 'supporting', 'minor'] })
  @IsOptional()
  @IsString()
  @IsIn(['protagonist', 'antagonist', 'supporting', 'minor'])
  role?: string;

  @ApiPropertyOptional({ description: '人物简介', example: '一个普通少年' })
  @IsOptional()
  @IsString()
  description?: string;

  @ApiPropertyOptional({ description: '性格特征', example: { traits: ['坚韧', '善良'], motivation: '寻找失散的父亲', flaws: ['冲动'] } })
  @IsOptional()
  personality?: {
    traits?: string[];
    motivation?: string;
    flaws?: string[];
    [key: string]: any;
  };

  @ApiPropertyOptional({ description: '背景故事' })
  @IsOptional()
  @IsString()
  background?: string;

  @ApiPropertyOptional({ description: '人物关系', example: [{ character_id: '', relation: '师徒', description: '' }] })
  @IsOptional()
  @IsArray()
  relationships?: any[];

  @ApiPropertyOptional({ description: '出场章节列表', example: [1, 3, 5, 7] })
  @IsOptional()
  @IsArray()
  chapterAppearances?: number[];
}
