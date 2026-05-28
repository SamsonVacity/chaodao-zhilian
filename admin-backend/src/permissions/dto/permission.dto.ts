import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsString, IsOptional, IsArray, ValidateNested, IsEnum, IsUUID } from 'class-validator';
import { Type } from 'class-transformer';
import { PermissionLevel } from '../entities/service-permission.entity';

export class UpsertPermissionDto {
  @ApiProperty({ description: '用户 UUID' })
  @IsUUID()
  userId: string;

  @ApiProperty({ description: '服务 UUID' })
  @IsUUID()
  serviceId: string;

  @ApiProperty({ description: '权限级别', enum: PermissionLevel })
  @IsEnum(PermissionLevel)
  level: PermissionLevel;

  @ApiPropertyOptional({ description: '授权人 UUID' })
  @IsOptional()
  @IsUUID()
  grantedBy?: string;
}

export class BatchPermissionItemDto {
  @ApiProperty({ description: '用户 UUID' })
  @IsUUID()
  userId: string;

  @ApiProperty({ description: '服务 UUID' })
  @IsUUID()
  serviceId: string;

  @ApiProperty({ description: '权限级别', enum: PermissionLevel })
  @IsEnum(PermissionLevel)
  level: PermissionLevel;
}

export class BatchUpsertPermissionDto {
  @ApiProperty({ description: '权限列表', type: [BatchPermissionItemDto] })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => BatchPermissionItemDto)
  items: BatchPermissionItemDto[];

  @ApiPropertyOptional({ description: '授权人 UUID' })
  @IsOptional()
  @IsUUID()
  grantedBy?: string;
}

export class QueryPermissionDto {
  @ApiPropertyOptional({ description: '按用户 UUID 筛选' })
  @IsOptional()
  @IsUUID()
  userId?: string;

  @ApiPropertyOptional({ description: '按服务 UUID 筛选' })
  @IsOptional()
  @IsUUID()
  serviceId?: string;
}
