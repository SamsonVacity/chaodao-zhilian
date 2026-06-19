import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsString, IsNotEmpty, IsOptional, IsInt, Min, MaxLength } from 'class-validator';

export class CreateInviteCodeDto {
  @ApiPropertyOptional({ description: '自定义邀请码 (留空则自动生成)' })
  @IsString() @IsOptional() @MaxLength(32)
  code?: string;

  @ApiPropertyOptional({ description: '最大使用次数 (0=不限制)', default: 1 })
  @IsInt() @Min(0) @IsOptional()
  maxUses?: number;

  @ApiPropertyOptional({ description: '过期时间 (ISO 格式，null=永不过期)' })
  @IsOptional()
  expiresAt?: string | null;

  @ApiPropertyOptional({ description: '备注' })
  @IsString() @IsOptional() @MaxLength(200)
  remark?: string;
}

export class UpdateInviteCodeDto {
  @ApiPropertyOptional({ description: '是否启用' })
  @IsOptional()
  isActive?: boolean;

  @ApiPropertyOptional({ description: '最大使用次数' })
  @IsInt() @Min(0) @IsOptional()
  maxUses?: number;

  @ApiPropertyOptional({ description: '过期时间' })
  @IsOptional()
  expiresAt?: string | null;

  @ApiPropertyOptional({ description: '备注' })
  @IsString() @IsOptional() @MaxLength(200)
  remark?: string;
}

export class ValidateInviteCodeDto {
  @ApiProperty({ description: '邀请码' })
  @IsString() @IsNotEmpty()
  code: string;
}
