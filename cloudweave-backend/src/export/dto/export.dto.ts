import { ApiProperty } from '@nestjs/swagger';
import { IsString, IsIn } from 'class-validator';

export class ExportDto {
  @ApiProperty({ description: '导出格式', example: 'txt', enum: ['txt', 'epub', 'pdf'] })
  @IsString()
  @IsIn(['txt', 'epub', 'pdf'])
  format: 'txt' | 'epub' | 'pdf';
}
