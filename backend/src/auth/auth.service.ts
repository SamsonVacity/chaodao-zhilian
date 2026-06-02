import {
  Injectable,
  UnauthorizedException,
  ConflictException,
  Logger,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcryptjs';
import { UsersService } from '../users/users.service';
import { RegisterDto } from './dto/register.dto';
import { LoginDto } from './dto/login.dto';
import { verifyPassword, hashPassword, isBcryptHash } from './password-utils';

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    private usersService: UsersService,
    private jwtService: JwtService,
  ) {}

  async validateUser(username: string, password: string): Promise<any> {
    const user = await this.usersService.findByUsernameWithPassword(username);
    if (!user) return null;

    const ok = verifyPassword(password, user.password);
    if (!ok) return null;

    const { password: _, ...result } = user;
    return result;
  }

  async register(dto: RegisterDto) {
    const existingUser = await this.usersService.findByUsername(dto.username);
    if (existingUser) throw new ConflictException('用户名已存在');

    const existingEmail = await this.usersService.findByEmail(dto.email);
    if (existingEmail) throw new ConflictException('邮箱已存在');

    const hashedPassword = hashPassword(dto.password);
    const user = await this.usersService.create({
      username: dto.username,
      email: dto.email,
      nickname: dto.nickname,
      password: hashedPassword,
      role: 'user' as any, // 强制普通用户，管理员只能由数据库直接设置
    });

    const { password: _, ...result } = user;
    return this.generateTokens(result);
  }

  async login(dto: LoginDto) {
    const user = await this.usersService.findByUsernameWithPassword(dto.username);
    if (!user) throw new UnauthorizedException('用户名或密码错误');

    const ok = verifyPassword(dto.password, user.password);
    if (!ok) throw new UnauthorizedException('用户名或密码错误');

    if (!user.isActive) throw new UnauthorizedException('账号已被禁用');

    // bcrypt → pbkdf2 自动迁移
    if (isBcryptHash(user.password)) {
      const newHash = hashPassword(dto.password);
      await this.usersService.update(user.id, { password: newHash });
      this.logger.log(`用户 ${user.username} 密码已从 bcrypt 迁移为 pbkdf2`);
    }

    await this.usersService.updateLastLogin(user.id);

    const { password: _, ...safeUser } = user;
    return this.generateTokens(safeUser);
  }

  async refreshToken(refreshToken: string) {
    const payload = this.jwtService.verify(refreshToken, {
      secret: process.env.JWT_SECRET,
    });
    if (!payload) throw new UnauthorizedException('无效的刷新Token');

    const user = await this.usersService.findById(payload.sub);
    if (!user) throw new UnauthorizedException('用户不存在');

    const { password: _, ...safeUser } = user;
    return this.generateTokens(safeUser);
  }

  async getProfile(userId: string) {
    const user = await this.usersService.findById(userId);
    if (!user) throw new UnauthorizedException('用户不存在');
    const { password: _, ...safeUser } = user;
    return safeUser;
  }

  async resetPassword(userId: string, oldPassword: string, newPassword: string) {
    const user = await this.usersService.findById(userId);
    if (!user) throw new UnauthorizedException('用户不存在');
    const userWithPw = await this.usersService.findByUsernameWithPassword(user.username);
    if (!userWithPw) throw new UnauthorizedException('用户不存在');

    if (!verifyPassword(oldPassword, userWithPw.password)) {
      throw new UnauthorizedException('原密码错误');
    }

    const hashedPassword = hashPassword(newPassword);
    await this.usersService.update(userId, { password: hashedPassword });
    return { message: '密码已修改' };
  }

  private generateTokens(user: any) {
    const payload = { sub: user.id, username: user.username, role: user.role };
    return {
      accessToken: this.jwtService.sign(payload),
      refreshToken: this.jwtService.sign(payload, { expiresIn: '30d' }),
      user,
    };
  }
}
