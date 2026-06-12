import { Injectable, NestMiddleware, UnauthorizedException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Token, TokenStatus } from '../tokens/token.entity';
import { Request, Response, NextFunction } from 'express';
import * as jwt from 'jsonwebtoken';

/**
 * 令牌验证中间件
 *
 * 支持两种鉴权方式：
 * - Bearer sk-xxx  → API Key 鉴权（原有逻辑）
 * - Bearer eyJhbG… → JWT 鉴权（与 cdzl-backend 共享）
 */
@Injectable()
export class TokenAuthMiddleware implements NestMiddleware {
  private readonly jwtSecret = process.env.JWT_SECRET || '';

  constructor(
    @InjectRepository(Token)
    private readonly tokenRepo: Repository<Token>,
  ) {}

  async use(req: Request, _res: Response, next: NextFunction) {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      throw new UnauthorizedException('Missing or invalid Authorization header');
    }

    const key = authHeader.slice(7).trim();
    if (!key) {
      throw new UnauthorizedException('Empty bearer token');
    }

    // 判断是 JWT 还是 API Key
    const isJwt = key.startsWith('eyJ');

    if (isJwt) {
      // ──── JWT 鉴权 ────
      if (!this.jwtSecret) {
        throw new UnauthorizedException('JWT_SECRET not configured');
      }
      let payload: any;
      try {
        payload = jwt.verify(key, this.jwtSecret);
      } catch (err: any) {
        throw new UnauthorizedException(`Invalid JWT: ${err.message}`);
      }
      const userId = payload.sub || payload.userId || payload.id;
      const role = payload.role || 'user';
      (req as any).jwtUser = { userId, role, username: payload.username || payload.name };
      const groupMap: Record<string, string> = {
        admin: 'default', maintainer: 'default', senior: 'default',
        user: 'default', guest: 'guest',
      };
      (req as any).group = groupMap[role] || 'default';
      next();
      return;
    }

    // ──── API Key 鉴权（原有逻辑）────
    const token = await this.tokenRepo.findOne({ where: { key } });
    if (!token) {
      throw new UnauthorizedException('Invalid API key');
    }

    // 状态检查
    if (token.status === TokenStatus.DISABLED) {
      throw new UnauthorizedException('API key is disabled');
    }
    if (token.status === TokenStatus.EXPIRED) {
      throw new UnauthorizedException('API key has expired');
    }
    if (token.status === TokenStatus.EXHAUSTED) {
      throw new UnauthorizedException('API key quota exhausted');
    }

    // 过期时间检查
    if (token.expiredTime !== -1 && token.expiredTime < Math.floor(Date.now() / 1000)) {
      // 自动标记过期
      token.status = TokenStatus.EXPIRED;
      await this.tokenRepo.save(token);
      throw new UnauthorizedException('API key has expired');
    }

    // 额度检查
    if (!token.unlimitedQuota && token.remainQuota <= 0) {
      token.status = TokenStatus.EXHAUSTED;
      await this.tokenRepo.save(token);
      throw new UnauthorizedException('API key quota exhausted');
    }
    // 每日配额检查
    if (token.dailyQuota > 0 && token.dailyUsed >= token.dailyQuota) {
      throw new UnauthorizedException('API key daily quota exhausted');
    }
    // 每月配额检查
    if (token.monthlyQuota > 0 && token.monthlyUsed >= token.monthlyQuota) {
      throw new UnauthorizedException('API key monthly quota exhausted');
    }

    // IP 白名单检查
    if (token.subnet) {
      const clientIp = req.ip || req.socket.remoteAddress || '';
      const allowed = this.checkSubnet(clientIp, token.subnet);
      if (!allowed) {
        throw new UnauthorizedException('IP not in whitelist');
      }
    }

    // 挂载到 request
    (req as any).token = token;
    (req as any).group = 'default';

    // 更新最后使用时间
    token.lastUsedAt = new Date();
    await this.tokenRepo.save(token);

    next();
  }

  /** 简易 IP 白名单检查 */
  private checkSubnet(clientIp: string, subnet: string): boolean {
    const allowed = subnet.split(',').map((s) => s.trim());
    // 简易实现：精确匹配或前缀匹配
    const cleanIp = clientIp.replace(/^::ffff:/, '');
    return allowed.some((a) => cleanIp.startsWith(a) || cleanIp === a);
  }
}
