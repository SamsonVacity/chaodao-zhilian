import { Injectable, UnauthorizedException } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { ConfigService } from '@nestjs/config';
import { UsersService } from '../../users/users.service';
import { TokenBlacklist } from '../token-blacklist';
import { AccountActivity } from '../account-activity';

interface JwtPayload {
  sub: string;
  username: string;
  role: string;
  roleId?: string;
  tokenUse?: 'access' | 'refresh';
  sid?: string;
}

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(
    configService: ConfigService,
    private readonly usersService: UsersService,
    private readonly tokenBlacklist: TokenBlacklist,
    private readonly activity: AccountActivity,
  ) {
    super({
      /**
       * 【2026-11-29 短剧看板】增加 HttpOnly cookie 作为令牌来源。
       * 看板的缩略图/成片用 <img src> / <video src> 直链加载，浏览器不会给它们带
       * Authorization 头，只能靠同源 cookie。会话 cookie 本来就是 HttpOnly + Secure +
       * SameSite=Lax（跨站 POST 不带），比把 JWT 拼进 URL 安全得多。
       * 顺序：优先 header（正常 API 调用），其次 cookie（静态资源直链）。
       */
      jwtFromRequest: ExtractJwt.fromExtractors([
        ExtractJwt.fromAuthHeaderAsBearerToken(),
        (req: any): string | null => {
          const raw: string | undefined = req?.headers?.cookie;
          if (!raw) return null;
          for (const part of raw.split(';')) {
            const eq = part.indexOf('=');
            if (eq < 0) continue;
            if (part.slice(0, eq).trim() !== 'auth_token') continue;
            const value = part.slice(eq + 1).trim();
            try {
              return decodeURIComponent(value);
            } catch {
              return value;
            }
          }
          return null;
        },
      ]),
      ignoreExpiration: false,
      secretOrKey: configService.get<string>('JWT_SECRET') || '',
    });
  }

  /**
   * 【安全加固 2026-11-29】
   * 旧实现只验签名、不查库：管理员禁用或删除某个账号后，
   * 该账号已签发的 token 仍能用到自然过期（refreshToken 还有 30 天），
   * 等于「禁用」按钮不生效。
   *
   * 现在每个受保护请求校验一次账号状态；顺便用库里最新的 role，
   * 这样降权/提权也是立即生效的。
   */
  async validate(payload: JwtPayload & { purpose?: string }) {
    // 【两步验证 2026-11-29】登录第一步签发的临时票据（purpose=mfa）
    // 只能用于 /auth/mfa/verify，绝不能被当成访问令牌使用。
    if (!payload?.sub || payload.purpose || (payload.tokenUse && payload.tokenUse !== 'access')) {
      throw new UnauthorizedException('无效的访问令牌');
    }
    if (typeof payload.sid !== 'string' || !payload.sid.trim()) {
      throw new UnauthorizedException('登录会话缺少设备记录，请重新登录');
    }
    if (this.tokenBlacklist.isFamilyRevoked(payload.sid)) {
      throw new UnauthorizedException('登录会话已撤销');
    }

    // A session-bound access request must resolve to a live device record.
    // Legacy enrollment belongs to the verified renewal flow, not ordinary requests.
    if (await this.activity.state(payload.sub, payload.sid) !== 'active') {
      throw new UnauthorizedException('登录会话已失效');
    }
    const user = await this.usersService.findById(payload.sub);
    if (!user || !user.isActive) {
      throw new UnauthorizedException('账号不存在或已被禁用');
    }

    const principal = {
      id: user.id,
      username: user.username,
      role: user.role,
      roleId: user.roleId || null,
    };
    // Available to the self-service controller, never serialized as profile data.
    return Object.defineProperty(principal, 'sid', { value: payload.sid, enumerable: false });
  }
}
