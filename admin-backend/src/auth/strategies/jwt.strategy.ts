/**
 * JWT 策略
 *
 * 功能：从请求头提取 Bearer Token，验证签名并解析 payload
 * payload 结构：{ sub: 用户ID, username: 用户名, role: 角色 }
 */
import { Injectable } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { ConfigService } from '@nestjs/config';

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(config: ConfigService) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: config.get('JWT_SECRET', ''),
    });
  }

  /** Token 验证通过后，返回用户信息挂载到 request.user */
  async validate(payload: any) {
    return { id: payload.sub, username: payload.username, role: payload.role };
  }
}
