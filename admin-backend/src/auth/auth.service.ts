/**
 * 认证服务
 *
 * 功能：用户登录验证、JWT Token 签发
 * 安全：密码使用 bcrypt 加密比对，错误信息统一返回"用户名或密码错误"
 */
import { Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { UsersService } from '../users/users.service';
import * as bcrypt from 'bcrypt';
import * as crypto from 'crypto';

/**
 * 密码验证（兼容 bcrypt 和 pbkdf2 两种格式）
 * - bcrypt: $2 开头
 * - pbkdf2: salt:hash 格式（主后端注册用户使用）
 */
function verifyPassword(input: string, stored: string): boolean {
  if (stored.startsWith('$2')) {
    return bcrypt.compareSync(input, stored);
  }
  if (stored.includes(':')) {
    const [salt, expected] = stored.split(':');
    const computed = crypto.pbkdf2Sync(input, salt, 10000, 64, 'sha512').toString('hex');
    return computed === expected;
  }
  return false;
}

@Injectable()
export class AuthService {
  constructor(private jwt: JwtService, private users: UsersService) {}

  /**
   * 管理员登录
   * 1. 根据用户名查找用户
   * 2. bcrypt 比对密码
   * 3. 检查账号是否启用
   * 4. 签发 JWT Token
   */
  async login(username: string, password: string) {
    const user = await this.users.findByUsername(username).catch(() => null);
    if (!user) throw new UnauthorizedException('用户名或密码错误');

    const valid = verifyPassword(password, user.password);
    if (!valid) throw new UnauthorizedException('用户名或密码错误');

    if (!user.isActive) throw new UnauthorizedException('账号已被禁用');

    // 更新最后登录时间
    await this.users.update(user.id, { lastLoginAt: new Date() } as any).catch(() => {});

    // 签发 Token，payload 包含用户 ID、用户名、角色
    const payload = { sub: user.id, username: user.username, role: user.role };
    return {
      accessToken: this.jwt.sign(payload),
      expiresIn: 86400,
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

  /** 验证 Token 有效性 */
  async verifyToken(token: string) {
    try { return this.jwt.verify(token); }
    catch { throw new UnauthorizedException('Token 无效或已过期'); }
  }
}
