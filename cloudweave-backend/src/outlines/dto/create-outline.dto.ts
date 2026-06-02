import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsString, IsOptional, IsInt, Min, Max, MaxLength, IsUUID } from 'class-validator';

export class CreateOutlineDto {
  @ApiProperty({ description: '标题', example: '第一卷 觉醒' })
  @IsString()
  @MaxLength(500)
  title: string;

  @ApiPropertyOptional({ description: '摘要' })
  @IsOptional()
  @IsString()
  summary?: string;

  @ApiPropertyOptional({ description: '章节正文内容' })
  @IsOptional()
  @IsString()
  content?: string;

  @ApiPropertyOptional({ description: '父节点 ID（不传则为顶层）' })
  @IsOptional()
  @IsUUID()
  parentId?: string;

  @ApiPropertyOptional({ description: '层级深度（0=卷, 1=章, 2=节）', example: 0 })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(5)
  depth: number = 0;

  @ApiPropertyOptional({ description: '排序权重（值越小越靠前）', example: 1 })
  @IsOptional()
  @IsInt()
  @Min(0)
  sortOrder?: number;

  @ApiPropertyOptional({ description: '情节点（JSON 数组）' })
  @IsOptional()
  plotPoints?: any[];
}
