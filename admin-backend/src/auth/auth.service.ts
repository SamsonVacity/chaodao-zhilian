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

    const valid = await bcrypt.compare(password, user.password);
    if (!valid) throw new UnauthorizedException('用户名或密码错误');

    if (!user.isActive) throw new UnauthorizedException('账号已被禁用');

    // 签发 Token，payload 包含用户 ID、用户名、角色
    const payload = { sub: user.id, username: user.username, role: user.role };
    return {
      accessToken: this.jwt.sign(payload),
      expiresIn: 3600,
      user: { id: user.id, username: user.username, role: user.role, nickname: user.nickname },
    };
  }

  /** 验证 Token 有效性 */
  async verifyToken(token: string) {
    try { return this.jwt.verify(token); }
    catch { throw new UnauthorizedException('Token 无效或已过期'); }
  }
}
