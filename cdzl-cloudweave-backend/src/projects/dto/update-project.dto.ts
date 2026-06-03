import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsString, IsOptional, IsInt, Min, Max, MaxLength } from 'class-validator';

export class UpdateProjectDto {
  @ApiPropertyOptional({ description: '小说标题' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  title?: string;

  @ApiPropertyOptional({ description: '小说简介' })
  @IsOptional()
  @IsString()
  description?: string;

  @ApiPropertyOptional({ description: '类型' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  genre?: string;

  @ApiPropertyOptional({ description: '目标字数' })
  @IsOptional()
  @IsInt()
  @Min(1000)
  @Max(10000000)
  targetWords?: number;

  @ApiPropertyOptional({ description: '项目状态', enum: ['draft','writing','completed','archived'] })
  @IsOptional()
  @IsString()
  status?: string;

  @ApiPropertyOptional({ description: '项目配置（JSON）' })
  @IsOptional()
  config?: Record<string, any>;

  @ApiPropertyOptional({ description: '存储路径' })
  @IsOptional()
  @IsString()
  storagePath?: string;
}
