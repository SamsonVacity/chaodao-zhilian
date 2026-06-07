import { ApiProperty } from '@nestjs/swagger';
import { IsString, IsNotEmpty, IsOptional, IsInt, Min } from 'class-validator';

export class CreateTokenDto {
  @ApiProperty({ description: '令牌名称' })
  @IsString()
  @IsNotEmpty()
  name: string;

  @ApiProperty({ description: '配额 (-1=无限)', default: -1 })
  @IsInt()
  @Min(-1)
  @IsOptional()
  quota?: number;

  @ApiProperty({ description: '过期时间', required: false })
  @IsOptional()
  expiresAt?: string;
}

export class UpdateTokenDto {
  @ApiProperty({ description: '令牌名称', required: false })
  @IsString()
  @IsOptional()
  name?: string;

  @ApiProperty({ description: '状态', required: false })
  @IsInt()
  @Min(0)
  @IsOptional()
  status?: number;

  @ApiProperty({ description: '配额', required: false })
  @IsInt()
  @Min(-1)
  @IsOptional()
  quota?: number;

  @ApiProperty({ description: '过期时间', required: false })
  @IsOptional()
  expiresAt?: string;
}
