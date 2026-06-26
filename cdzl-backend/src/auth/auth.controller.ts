import {
  Controller,
  Post,
  Get,
  Put,
  Body,
  HttpCode,
  HttpStatus,
  Req,
  Res,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { Response } from 'express';
import { AuthService } from './auth.service';
import { LoginDto } from './dto/login.dto';
import { RegisterDto } from './dto/register.dto';
import { RefreshTokenDto } from './dto/refresh-token.dto';
import { UpdateProfileDto } from './dto/update-profile.dto';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Public } from '../common/decorators/public.decorator';
import { getClientIp } from '../common/utils/ip.util';

@ApiTags('认证')
@Controller('auth')
export class AuthController {
  constructor(private authService: AuthService) {}

  @Post('register')
  @Public()
  @ApiOperation({ summary: '用户注册（普通用户）' })
  async register(@Body() dto: RegisterDto) {
    return this.authService.register(dto);
  }

  @Post('login')
  @Public()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: '用户登录' })
  async login(@Body() dto: LoginDto, @Req() req: any, @Res({ passthrough: true }) res: Response) {
    const result = await this.authService.login(dto, getClientIp(req), req.headers?.['user-agent']);
    // 设置 HttpOnly cookie，供 Nginx auth_request 使用
    res.cookie('auth_token', result.accessToken, {
      httpOnly: true,
      secure: false,          // 内网 HTTP，生产 Nginx 会处理 HTTPS
      sameSite: 'lax',
      path: '/',
      maxAge: 24 * 60 * 60 * 1000, // 24h
    });
    return result;
  }

  @Post('logout')
  @ApiBearerAuth()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: '用户登出' })
  async logout(@CurrentUser('id') userId: string, @Req() req: any, @Res({ passthrough: true }) res: Response) {
    const token = req.headers?.authorization?.replace('Bearer ', '') || req.cookies?.auth_token;
    await this.authService.logout(userId, getClientIp(req), req.headers?.['user-agent'], token);
    res.clearCookie('auth_token', { path: '/' });
    return { message: '已登出' };
  }

  @Post('refresh')
  @Public()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: '刷新 Token' })
  async refreshToken(@Body() dto: RefreshTokenDto) {
    return this.authService.refreshToken(dto.refreshToken);
  }

  @Get('profile')
  @ApiBearerAuth()
  @ApiOperation({ summary: '获取当前用户信息' })
  async getProfile(@CurrentUser('id') userId: string) {
    return this.authService.getProfile(userId);
  }

  @Put('profile')
  @ApiBearerAuth()
  @ApiOperation({ summary: '更新当前用户信息' })
  async updateProfile(
    @CurrentUser('id') userId: string,
    @Body() dto: UpdateProfileDto,
  ) {
    return this.authService.updateProfile(userId, dto);
  }

  @Put('password')
  @ApiBearerAuth()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: '修改密码' })
  async changePassword(
    @CurrentUser('id') userId: string,
    @Body() body: { oldPassword: string; newPassword: string },
  ) {
    await this.authService.resetPassword(userId, body.oldPassword, body.newPassword);
    return { message: '密码修改成功' };
  }

  @Get('verify')
  @Public()
  @ApiOperation({ summary: '验证 Token + 自动续期（供 Nginx auth_request 及前端轮询使用）' })
  async verify(@Req() req: any, @Res() res: Response) {
    // 先从 cookie 取，再从 Authorization header 取
    let token: string | undefined = req.cookies?.auth_token;
    if (!token) {
      const authHeader = req.headers?.authorization;
      if (authHeader?.startsWith('Bearer ')) {
        token = authHeader.slice(7);
      }
    }
    if (!token) {
      return res.status(401).json({ error: '未登录' });
    }
    try {
      const { user, newToken } = await this.authService.verifyWithRefresh(token);
      // 用新 token（如果有换发）或原 token 续期 cookie
      const cookieToken = newToken || token;
      res.cookie('auth_token', cookieToken, {
        httpOnly: true,
        secure: false,
        sameSite: 'lax',
        path: '/',
        maxAge: 24 * 60 * 60 * 1000,
      });
      return res.status(200).json({
        valid: true,
        user,
        ...(newToken ? { newToken } : {}),
      });
    } catch {
      res.clearCookie('auth_token', { path: '/' });
      return res.status(401).json({ error: 'Token 无效或已过期' });
    }
  }
}
