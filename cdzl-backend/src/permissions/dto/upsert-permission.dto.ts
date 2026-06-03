import { IsUUID, IsEnum, IsOptional } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';
import { PermissionLevel } from '../entities/service-permission.entity';

export class UpsertPermissionDto {
  @ApiProperty({ description: '用户 ID' })
  @IsUUID()
  userId: string;

  @ApiProperty({ description: '服务 ID' })
  @IsUUID()
  serviceId: string;

  @ApiProperty({ description: '权限级别', enum: PermissionLevel })
  @IsEnum(PermissionLevel)
  level: PermissionLevel;
}

export class BatchUpsertPermissionDto {
  @ApiProperty({ description: '用户 ID' })
  @IsUUID()
  userId: string;

  @ApiProperty({ description: '权限列表' })
  permissions: {
    serviceId: string;
    level: PermissionLevel;
  }[];
}
