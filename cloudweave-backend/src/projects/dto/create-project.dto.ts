import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsString, IsOptional, IsInt, Min, Max, MaxLength } from 'class-validator';

export class CreateProjectDto {
  @ApiProperty({ description: '小说标题', example: '星辰大海' })
  @IsString()
  @MaxLength(500)
  title: string;

  @ApiPropertyOptional({ description: '小说简介', example: '一个少年的修炼之路' })
  @IsOptional()
  @IsString()
  description?: string;

  @ApiPropertyOptional({ description: '类型', example: '玄幻', enum: ['玄幻','科幻','都市','历史','悬疑','言情','武侠','仙侠','其他'] })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  genre?: string;

  @ApiPropertyOptional({ description: '目标字数', example: 100000, default: 100000 })
  @IsOptional()
  @IsInt()
  @Min(1000)
  @Max(10000000)
  targetWords?: number;

  @ApiPropertyOptional({ description: '项目配置（JSON）' })
  @IsOptional()
  config?: Record<string, any>;
}
