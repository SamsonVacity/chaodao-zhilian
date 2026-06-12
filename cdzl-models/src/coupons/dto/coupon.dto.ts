import { ApiProperty } from '@nestjs/swagger';
import { IsString, IsNotEmpty, IsOptional, IsInt, IsNumber, Min } from 'class-validator';

export class CreateCouponDto {
  @ApiProperty({ description: '类型 (amount/percent)', default: 'amount' })
  @IsString() @IsOptional()
  type?: string;

  @ApiProperty({ description: '面值', default: 100 })
  @IsNumber() @Min(0) @IsOptional()
  value?: number;

  @ApiProperty({ description: '最大使用次数 (0=不限)', default: 1 })
  @IsInt() @Min(0) @IsOptional()
  maxUse?: number;

  @ApiProperty({ description: '过期时间 (时间戳，-1=永不过期)', default: -1 })
  @IsInt() @Min(-1) @IsOptional()
  expiredTime?: number;

  @ApiProperty({ description: '备注', required: false })
  @IsString() @IsOptional()
  remark?: string;
}

export class BatchCreateCouponDto {
  @ApiProperty({ description: '生成数量', default: 10 })
  @IsInt() @Min(1)
  count: number;

  @ApiProperty({ description: '类型', default: 'amount' })
  @IsString() @IsOptional()
  type?: string;

  @ApiProperty({ description: '面值', default: 100 })
  @IsNumber() @Min(0) @IsOptional()
  value?: number;

  @ApiProperty({ description: '最大使用次数', default: 1 })
  @IsInt() @Min(0) @IsOptional()
  maxUse?: number;

  @ApiProperty({ description: '过期时间', default: -1 })
  @IsInt() @Min(-1) @IsOptional()
  expiredTime?: number;

  @ApiProperty({ description: '备注', required: false })
  @IsString() @IsOptional()
  remark?: string;
}

export class RedeemCouponDto {
  @ApiProperty({ description: '优惠券码' })
  @IsString() @IsNotEmpty()
  code: string;
}
