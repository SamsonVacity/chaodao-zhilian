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
import { MfaService } from './mfa.service';
import { AccountRecoveryService } from './account-recovery.service';
import { LoginDto } from './dto/login.dto';
import { RegisterDto } from './dto/register.dto';
import { RefreshTokenDto } from './dto/refresh-token.dto';
import { UpdateProfileDto } from './dto/update-profile.dto';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Public } from '../common/decorators/public.decorator';
import { getClientIp } from '../common/utils/ip.util';
import { AuditService } from '../audit/audit.service';

/**
 * 会话 cookie 的作用域必须是 .cdzl.cloud。
 * 不写 Domain 时浏览器按 host-only 处理，cdzl.cloud 登录后
 * plotpilot.cdzl.cloud 带不上这个 cookie，Nginx auth_request 就会一直 401。
 */
const COOKIE_NAME = 'auth_token';
const COOKIE_DOMAIN = '.cdzl.cloud';

/** 极简 Cookie 解析：避免为一行逻辑引入 cookie-parser 依赖 */
function readCookie(req: any, name: string): string | undefined {
  const raw: string | undefined = req?.headers?.cookie;
  if (!raw) return undefined;
  for (const part of raw.split(';')) {
    const eq = part.indexOf('=');
    if (eq < 0) continue;
    if (part.slice(0, eq).trim() !== name) continue;
    const value = part.slice(eq + 1).trim();
    try {
      return decodeURIComponent(value);
    } catch {
      return value;
    }
  }
  return undefined;
}

@ApiTags('认证')
@Controller('auth')
export class AuthController {
  constructor(
    private authService: AuthService,
    private mfaService: MfaService,
    private audit: AuditService,
    private recovery: AccountRecoveryService,
  ) {}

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
    let result: any;
    try {
      result = await this.authService.login(dto, getClientIp(req), req.headers?.['user-agent']);
    } catch (e: any) {
      // 登录失败必须落下「试的是哪个账号、从哪来、为什么失败」，
      // 否则事后只能看到一条 401，无法判断是撞库还是用户打错密码。
      await this.audit.log({
        action: 'login',
        resource: 'auth',
        // 失败时不知道对方是谁，但「被尝试登录的账号名」必须记下来，这是追查撞库的唯一线索
        operatorName: dto?.username,
        targetName: dto?.username,
        severity: 'high',
        details: {
          username: dto?.username,
          reason: Array.isArray(e?.response?.message) ? e.response.message.join('; ') : e?.message,
        },
      }).catch(() => {});
      throw e;
    }
    // 【两步验证】开了 MFA 的账号这一步只拿到 5 分钟临时票据，绝不能落 cookie，
    // 否则未完成二次验证的会话已经能满足 Nginx auth_request，MFA 等于没开。
    if ((result as any).mfaRequired) {
      return result;
    }
    // 设置 HttpOnly cookie，供 Nginx auth_request 使用（跨子域，故带 Domain）
    res.cookie(COOKIE_NAME, result.accessToken, {
      httpOnly: true,
      secure: process.env.COOKIE_SECURE !== 'false', // 生产强制 Secure，本地 http 调试可设 COOKIE_SECURE=false
      sameSite: 'lax',
      path: '/',
      domain: COOKIE_DOMAIN,
      maxAge: 24 * 60 * 60 * 1000, // 24h
    });
    return result;
  }

  @Post('mfa/verify')
  @Public()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: '两步验证：临时票据 + 动态码 → 正式登录' })
  async verifyMfa(
    @Body() body: { mfaToken: string; code: string },
    @Req() req: any,
    @Res({ passthrough: true }) res: Response,
  ) {
    let result: any;
    try {
      result = await this.authService.completeMfaLogin(
        body?.mfaToken,
        body?.code,
        getClientIp(req),
        req.headers?.['user-agent'],
      );
    } catch (e: any) {
      // 动态码被穷举是典型的攻击特征，失败必须留痕
      await this.audit.log({
        action: 'login_mfa_challenge',
        resource: 'auth',
        targetName: '两步验证失败',
        severity: 'high',
        details: {
          reason: Array.isArray(e?.response?.message) ? e.response.message.join('; ') : e?.message,
        },
      }).catch(() => {});
      throw e;
    }
    res.cookie(COOKIE_NAME, result.accessToken, {
      httpOnly: true,
      secure: process.env.COOKIE_SECURE !== 'false',
      sameSite: 'lax',
      path: '/',
      domain: COOKIE_DOMAIN,
      maxAge: 24 * 60 * 60 * 1000,
    });
    return result;
  }

  @Get('mfa/status')
  @ApiBearerAuth()
  @ApiOperation({ summary: '查询当前账号的两步验证状态' })
  async mfaStatus(@CurrentUser('id') userId: string) {
    return this.mfaService.getStatus(userId);
  }

  @Post('mfa/setup')
  @ApiBearerAuth()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: '生成两步验证密钥与二维码（尚未开启）' })
  async mfaSetup(@CurrentUser() user: any) {
    return this.mfaService.setup(user.id, user.username);
  }

  @Post('mfa/enable')
  @ApiBearerAuth()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: '确认动态码后正式开启两步验证，返回备用码' })
  async mfaEnable(
    @CurrentUser('id') userId: string,
    @Body() body: { code: string },
  ) {
    return this.mfaService.enable(userId, body?.code);
  }

  @Post('mfa/disable')
  @ApiBearerAuth()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: '关闭两步验证（需密码 + 动态码/备用码）' })
  async mfaDisable(
    @CurrentUser('id') userId: string,
    @Body() body: { password: string; code: string },
  ) {
    return this.authService.disableMfa(userId, body?.password, body?.code);
  }

  @Post('logout')
  @ApiBearerAuth()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: '用户登出' })
  async logout(@CurrentUser('id') userId: string, @Req() req: any, @Res({ passthrough: true }) res: Response) {
    const token = req.headers?.authorization?.replace('Bearer ', '') || readCookie(req, COOKIE_NAME);
    await this.authService.logout(userId, getClientIp(req), req.headers?.['user-agent'], token);
    res.clearCookie(COOKIE_NAME, { path: '/', domain: COOKIE_DOMAIN });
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

  @Post('account/close')
  @ApiBearerAuth()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: '注销当前账号（软删除，保留历史资产）' })
  async closeAccount(
    @CurrentUser('id') userId: string,
    @Body() body: { password?: string },
  ) {
    return this.authService.closeAccount(userId, body?.password ?? '');
  }

  @Public()
  @Post('password/forgot')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: '申请密码重置邮件（邮箱不存在也返回成功）' })
  async forgotPassword(@Body() body: { email?: string }) {
    return this.recovery.requestPasswordReset(body?.email);
  }

  @Public()
  @Post('password/reset')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: '用一次性令牌重置密码' })
  async resetWithToken(@Body() body: { token?: string; newPassword?: string }) {
    return this.recovery.resetPassword(body?.token, body?.newPassword);
  }

  @Post('email/send-verification')
  @ApiBearerAuth()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: '发送邮箱验证信' })
  async sendVerification(@CurrentUser('id') userId: string) {
    return this.recovery.sendEmailVerification(userId);
  }

  @Post('email/verify')
  @ApiBearerAuth()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: '用一次性令牌完成邮箱验证' })
  async verifyEmail(@CurrentUser('id') userId: string, @Body() body: { token?: string }) {
    return this.recovery.verifyEmail(userId, body?.token);
  }

  @Get('email/status')
  @ApiBearerAuth()
  @ApiOperation({ summary: '当前邮箱与验证状态' })
  async emailStatus(@CurrentUser('id') userId: string) {
    return this.recovery.emailStatus(userId);
  }

  @Get('verify')
  @Public()
  @ApiOperation({ summary: '验证 Token + 自动续期（供 Nginx auth_request 及前端轮询使用）' })
  async verify(@Req() req: any, @Res() res: Response) {
    // 先从 cookie 取（Nginx auth_request 子请求），再从 Authorization header 取（浏览器轮询）
    let token: string | undefined = readCookie(req, COOKIE_NAME);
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
      res.cookie(COOKIE_NAME, cookieToken, {
        httpOnly: true,
        secure: process.env.COOKIE_SECURE !== 'false', // 生产强制 Secure，本地 http 调试可设 COOKIE_SECURE=false
        sameSite: 'lax',
        path: '/',
        domain: COOKIE_DOMAIN,
        maxAge: 24 * 60 * 60 * 1000,
      });
      // 透出身份给 Nginx auth_request_set（下游子服务靠这几个头识别用户）
      res.setHeader('X-Auth-User', String(user?.username || ''));
      res.setHeader('X-Auth-Role', String(user?.role || ''));
      res.setHeader('X-Auth-Sub', String(user?.sub || ''));
      return res.status(200).json({
        valid: true,
        user,
        ...(newToken ? { newToken } : {}),
      });
    } catch {
      res.clearCookie(COOKIE_NAME, { path: '/', domain: COOKIE_DOMAIN });
      return res.status(401).json({ error: 'Token 无效或已过期' });
    }
  }
}
