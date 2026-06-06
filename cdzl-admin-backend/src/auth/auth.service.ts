/**
 * 认证服务
 *
 * 功能：用户登录验证、JWT Token 签发
 * 安全：密码使用 pbkdf2 加密比对（与主后端统一）
 */
import { Injectable, UnauthorizedException, Logger } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { UsersService } from '../users/users.service';
import { AuditService } from '../audit/audit.service';
import { verifyPassword, hashPassword, isBcryptHash } from './password-utils';

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    private jwt: JwtService,
    private users: UsersService,
    private audit: AuditService,
  ) {}

  /**
   * 管理员登录
   * 1. 根据用户名查找用户
   * 2. bcrypt 比对密码
   * 3. 检查账号是否启用
   * 4. 签发 JWT Token
   */
  async login(username: string, password: string, ip?: string, userAgent?: string) {
    const user = await this.users.findByUsername(username).catch(() => null);
    if (!user) throw new UnauthorizedException('用户名或密码错误');

    const valid = verifyPassword(password, user.password);
    if (!valid) throw new UnauthorizedException('用户名或密码错误');

    if (!user.isActive) throw new UnauthorizedException('账号已被禁用');

    // bcrypt → pbkdf2 自动迁移
    if (isBcryptHash(user.password)) {
      const newHash = hashPassword(password);
      await this.users.update(user.id, { password: newHash } as any);
      this.logger.log(`用户 ${user.username} 密码已从 bcrypt 迁移为 pbkdf2`);
    }

    // 更新最后登录时间
    await this.users.update(user.id, { lastLoginAt: new Date() } as any).catch(() => {});

    // 记录审计日志
    await this.audit.log({
      userId: user.id,
      action: 'login',
      resource: 'auth',
      resourceId: user.id,
      details: { username: user.username, role: user.role },
      ip,
      userAgent,
      source: 'web',
    }).catch(() => {});

    // 签发 Token，payload 包含用户 ID、用户名、角色
    const payload = { sub: user.id, username: user.username, role: user.role };
    return {
      accessToken: this.jwt.sign(payload),
      refreshToken: this.jwt.sign(payload, { expiresIn: '7d' }),
      expiresIn: 86400, // 24小时
      user: {
        id: user.id,
        username: user.username,
        email: user.email,
        nickname: user.nickname,
        role: user.role,
        lastLoginAt: user.lastLoginAt,
        createdAt: user.createdAt,
      },
    };
  }

  /** 登出（记录审计日志） */
  async logout(userId: string, ip?: string, userAgent?: string) {
    await this.audit.log({
      userId,
      action: 'logout',
      resource: 'auth',
      resourceId: userId,
      ip,
      userAgent,
      source: 'web',
    }).catch(() => {});
  }

  /** 验证 Token 有效性 */
  async verifyToken(token: string) {
    try { return this.jwt.verify(token); }
    catch { throw new UnauthorizedException('Token 无效或已过期'); }
  }

  /** 刷新 Token */
  async refreshToken(refreshToken: string) {
    try {
      const payload = this.jwt.verify(refreshToken);
      const user = await this.users.findOne(payload.sub);
      if (!user || !user.isActive) throw new UnauthorizedException('用户不存在或已禁用');

      const newPayload = { sub: user.id, username: user.username, role: user.role };
      return {
        accessToken: this.jwt.sign(newPayload),
        refreshToken: this.jwt.sign(newPayload, { expiresIn: '7d' }),
        expiresIn: 86400,
      };
    } catch {
      throw new UnauthorizedException('RefreshToken 无效或已过期');
    }
  }
}
