import { Controller, Post, Body, Get, UseGuards, Request } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse } from '@nestjs/swagger';
import { AuthService } from './auth.service';
import { JwtAuthGuard } from './guards/jwt-auth.guard';
import { LoginDto } from './dto/login.dto';

@ApiTags('认证')
@Controller('admin/auth')
export class AuthController {
  constructor(private svc: AuthService) {}

  @Post('login')
  @ApiOperation({ summary: '管理后台登录' })
  @ApiResponse({ status: 200, description: '登录成功，返回 accessToken' })
  @ApiResponse({ status: 401, description: '用户名或密码错误 / 账号已被禁用' })
  login(@Body() body: LoginDto) {
    return this.svc.login(body.username, body.password);
  }

  @Get('profile')
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: '获取当前管理员信息' })
  @ApiResponse({ status: 200, description: '当前登录用户信息' })
  @ApiResponse({ status: 401, description: '未登录或 Token 过期' })
  getProfile(@Request() req: any) { return req.user; }
}
