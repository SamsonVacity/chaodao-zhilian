import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, IsEnum } from 'class-validator';
import { PaginationDto } from '../../common/dto/pagination.dto';

export class QueryMetricDto extends PaginationDto {
  @ApiPropertyOptional({ description: '服务器标识' })
  @IsOptional()
  @IsString()
  serverId?: string;

  @ApiPropertyOptional({ description: '统计周期', enum: ['1h', '24h', '7d'] })
  @IsOptional()
  @IsEnum(['1h', '24h', '7d'])
  period?: '1h' | '24h' | '7d';
}