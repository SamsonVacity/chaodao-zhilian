import { Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { UsersService } from '../users/users.service';
import * as bcrypt from 'bcrypt';

@Injectable()
export class AuthService {
  constructor(private jwt: JwtService, private users: UsersService) {}

  async login(username: string, password: string) {
    const user = await this.users.findByUsername(username).catch(() => null);
    if (!user) throw new UnauthorizedException('用户名或密码错误');

    const valid = await bcrypt.compare(password, user.password);
    if (!valid) throw new UnauthorizedException('用户名或密码错误');

    if (!user.isActive) throw new UnauthorizedException('账号已被禁用');

    const payload = { sub: user.id, username: user.username, role: user.role };
    return {
      accessToken: this.jwt.sign(payload),
      expiresIn: 3600,
      user: { id: user.id, username: user.username, role: user.role, nickname: user.nickname },
    };
  }

  async verifyToken(token: string) {
    try { return this.jwt.verify(token); }
    catch { throw new UnauthorizedException('Token 无效或已过期'); }
  }
}
