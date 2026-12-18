import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  ArrayMaxSize,
  IsArray,
  IsObject,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';

export class CreateGenerationDto {
  @ApiProperty({ description: '模板 key，来自 /memes/templates', example: 'petpet' })
  @IsString()
  @MaxLength(100)
  templateKey: string;

  @ApiProperty({ description: '文案列表，顺序与模板要求一致', example: ['冲'] })
  @IsArray()
  @ArrayMaxSize(10)
  @IsString({ each: true })
  @MaxLength(300, { each: true })
  texts: string[];

  @ApiPropertyOptional({ description: '已上传的源图 ID 列表，最多 4 张' })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(4)
  @IsString({ each: true })
  assetIds?: string[];

  @ApiPropertyOptional({ description: '模板选项，由模板信息声明' })
  @IsOptional()
  @IsObject()
  options?: Record<string, unknown>;
}

export class CaptionDto {
  @ApiProperty({ description: '模板名称或场景描述' })
  @IsString()
  @MaxLength(200)
  scene: string;

  @ApiPropertyOptional({ description: '需要的文案条数', default: 1 })
  count?: number;

  @ApiPropertyOptional({ description: '语气风格', example: '沙雕' })
  @IsOptional()
  @IsString()
  @MaxLength(50)
  tone?: string;
}
