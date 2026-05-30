/**
 * 登录请求 DTO
 *
 * 字段说明：
 *   username — 管理员用户名
 *   password — 密码（最少 6 位）
 */
import { ApiProperty } from '@nestjs/swagger';
import { IsString, MinLength } from 'class-validator';

export class LoginDto {
  @ApiProperty({ description: '用户名', example: 'admin' })
  @IsString()
  username: string;

  @ApiProperty({ description: '密码', example: 'admin123' })
  @IsString()
  @MinLength(1)
  password: string;
}
