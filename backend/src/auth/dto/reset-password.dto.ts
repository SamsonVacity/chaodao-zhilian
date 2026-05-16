import { ApiProperty } from '@nestjs/swagger';
import { IsString, IsEmail, IsOptional } from 'class-validator';

export class ResetPasswordDto {
  @ApiProperty({ description: '邮箱', example: 'user@example.com' })
  @IsEmail()
  email: string;

  @ApiProperty({ description: '旧密码', required: false })
  @IsOptional()
  @IsString()
  oldPassword?: string;

  @ApiProperty({ description: '新密码' })
  @IsString()
  newPassword: string;
}