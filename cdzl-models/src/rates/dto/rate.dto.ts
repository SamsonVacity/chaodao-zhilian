import { ApiProperty } from '@nestjs/swagger';
import { IsString, IsNotEmpty, IsOptional, IsNumber, IsBoolean, Min } from 'class-validator';

export class CreateRateDto {
  @ApiProperty({ description: '模型名称' })
  @IsString() @IsNotEmpty()
  model: string;

  @ApiProperty({ description: '输入费率 (每百万 token，USD)', default: 0 })
  @IsNumber() @Min(0) @IsOptional()
  inputRate?: number;

  @ApiProperty({ description: '输出费率 (每百万 token，USD)', default: 0 })
  @IsNumber() @Min(0) @IsOptional()
  outputRate?: number;

  @ApiProperty({ description: '阶梯定价规则 (JSON)', required: false })
  @IsString() @IsOptional()
  tieredPricing?: string;

  @ApiProperty({ description: '渠道 ID (null=全局)', required: false })
  @IsOptional()
  channelId?: number;

  @ApiProperty({ description: '分组 (null=所有)', required: false })
  @IsString() @IsOptional()
  group?: string;

  @ApiProperty({ description: '备注', required: false })
  @IsString() @IsOptional()
  remark?: string;
}

export class UpdateRateDto {
  @ApiProperty({ description: '输入费率', required: false })
  @IsNumber() @Min(0) @IsOptional()
  inputRate?: number;

  @ApiProperty({ description: '输出费率', required: false })
  @IsNumber() @Min(0) @IsOptional()
  outputRate?: number;

  @ApiProperty({ description: '阶梯定价规则 (JSON)', required: false })
  @IsString() @IsOptional()
  tieredPricing?: string;

  @ApiProperty({ description: '渠道 ID', required: false })
  @IsOptional()
  channelId?: number;

  @ApiProperty({ description: '分组', required: false })
  @IsString() @IsOptional()
  group?: string;

  @ApiProperty({ description: '启用状态', required: false })
  @IsBoolean() @IsOptional()
  enabled?: boolean;

  @ApiProperty({ description: '备注', required: false })
  @IsString() @IsOptional()
  remark?: string;
}
