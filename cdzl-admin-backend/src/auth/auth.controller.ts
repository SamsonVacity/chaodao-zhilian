/**
 * 认证控制器
 *
 * 接口列表：
 *   POST /admin/auth/login   — 管理员登录（返回 JWT Token）
 *   GET  /admin/auth/profile — 获取当前登录管理员信息
 */
import { Controller, Post, Body, Get, UseGuards, Request, Req } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse } from '@nestjs/swagger';
import { AuthService } from './auth.service';
import { JwtAuthGuard } from './guards/jwt-auth.guard';
import { LoginDto } from './dto/login.dto';
import { UsersService } from '../users/users.service';

@ApiTags('认证')
@Controller('admin/auth')
export class AuthController {
  constructor(private svc: AuthService, private users: UsersService) {}

  /** 管理员登录：验证用户名密码，返回 accessToken */
  @Post('login')
  @ApiOperation({ summary: '管理后台登录' })
  @ApiResponse({ status: 200, description: '登录成功，返回 accessToken' })
  @ApiResponse({ status: 401, description: '用户名或密码错误 / 账号已被禁用' })
  login(@Body() body: LoginDto, @Req() req: any) {
    return this.svc.login(body.username, body.password, req.ip, req.headers?.['user-agent']);
  }

  /** 刷新 Token */
  @Post('refresh')
  @ApiOperation({ summary: '刷新 accessToken' })
  @ApiResponse({ status: 200, description: '返回新的 accessToken' })
  @ApiResponse({ status: 401, description: 'RefreshToken 无效或已过期' })
  refresh(@Body('refreshToken') refreshToken: string) {
    return this.svc.refreshToken(refreshToken);
  }

  /** 登出（记录审计日志） */
  @Post('logout')
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: '登出' })
  @ApiResponse({ status: 200, description: '已登出' })
  async logout(@Req() req: any) {
    await this.svc.logout(req.user?.id, req.ip, req.headers?.['user-agent']);
    return { ok: true };
  }

  /** 获取当前登录用户信息（需要 Bearer Token） */
  @Get('profile')
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: '获取当前管理员信息' })
  @ApiResponse({ status: 200, description: '当前登录用户信息' })
  @ApiResponse({ status: 401, description: '未登录或 Token 过期' })
  async getProfile(@Request() req: any) {
    const user = await this.users.findOne(req.user.id);
    return user;
  }
}
