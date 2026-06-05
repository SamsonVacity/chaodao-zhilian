import { ApiProperty } from '@nestjs/swagger';
import { IsString, IsOptional, IsInt, Min, IsArray, ValidateNested } from 'class-validator';
import { Type } from 'class-transformer';

export class OutlineNodeDto {
  @ApiProperty({ description: '标题' })
  @IsString()
  title: string;

  @ApiProperty({ description: '层级深度（0=卷, 1=章）', example: 0 })
  @IsInt()
  @Min(0)
  depth: number;

  @ApiProperty({ description: '排序权重', example: 0 })
  @IsInt()
  @Min(0)
  sortOrder: number;

  @ApiProperty({ description: '摘要', required: false })
  @IsOptional()
  @IsString()
  summary?: string;

  @ApiProperty({ description: '子节点', required: false, type: [OutlineNodeDto] })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => OutlineNodeDto)
  children?: OutlineNodeDto[];
}

export class BatchSaveOutlineDto {
  @ApiProperty({ description: '大纲节点列表（嵌套结构）', type: [OutlineNodeDto] })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => OutlineNodeDto)
  outlines: OutlineNodeDto[];
}
