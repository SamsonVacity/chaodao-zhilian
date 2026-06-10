import { ApiProperty } from '@nestjs/swagger';
import { IsString, IsNotEmpty, IsOptional, IsInt, IsBoolean, Min } from 'class-validator';

export class CreateTokenDto {
  @ApiProperty({ description: '令牌名称' })
  @IsString() @IsNotEmpty()
  name: string;

  @ApiProperty({ description: '用户 ID', required: false })
  @IsInt() @IsOptional()
  userId?: number;

  @ApiProperty({ description: '无限额度', default: true })
  @IsBoolean() @IsOptional()
  unlimitedQuota?: boolean;

  @ApiProperty({ description: '剩余额度', default: 0 })
  @IsInt() @Min(0) @IsOptional()
  remainQuota?: number;

  @ApiProperty({ description: '过期时间 (时间戳，-1=永不过期)', default: -1 })
  @IsInt() @Min(-1) @IsOptional()
  expiredTime?: number;

  @ApiProperty({ description: '允许的模型列表 (逗号分隔)', required: false })
  @IsString() @IsOptional()
  models?: string;

  @ApiProperty({ description: 'IP 白名单 (逗号分隔)', required: false })
  @IsString() @IsOptional()
  subnet?: string;
}

export class UpdateTokenDto {
  @ApiProperty({ description: '令牌名称', required: false })
  @IsString() @IsOptional()
  name?: string;

  @ApiProperty({ description: '状态 (1=启用, 2=禁用, 3=过期, 4=用尽)', required: false })
  @IsInt() @Min(1) @IsOptional()
  status?: number;

  @ApiProperty({ description: '无限额度', required: false })
  @IsBoolean() @IsOptional()
  unlimitedQuota?: boolean;

  @ApiProperty({ description: '剩余额度', required: false })
  @IsInt() @Min(0) @IsOptional()
  remainQuota?: number;

  @ApiProperty({ description: '过期时间', required: false })
  @IsInt() @Min(-1) @IsOptional()
  expiredTime?: number;

  @ApiProperty({ description: '允许的模型列表', required: false })
  @IsString() @IsOptional()
  models?: string;

  @ApiProperty({ description: 'IP 白名单', required: false })
  @IsString() @IsOptional()
  subnet?: string;
}
