import { Injectable, NestMiddleware, UnauthorizedException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Token } from '../tokens/token.entity';
import { Request, Response, NextFunction } from 'express';

/**
 * 令牌验证中间件
 *
 * 从 Authorization: Bearer sk-xxx 提取令牌，验证：
 * 1. 令牌存在且 status=1
 * 2. 未过期
 * 3. 额度未用完
 */
@Injectable()
export class TokenAuthMiddleware implements NestMiddleware {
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

    const token = await this.tokenRepo.findOne({ where: { key } });
    if (!token) {
      throw new UnauthorizedException('Invalid API key');
    }

    if (token.status !== 1) {
      throw new UnauthorizedException('API key is disabled');
    }

    if (token.expiresAt && new Date(token.expiresAt) < new Date()) {
      throw new UnauthorizedException('API key has expired');
    }

    if (token.quota !== -1 && token.usedQuota >= token.quota) {
      throw new UnauthorizedException('API key quota exceeded');
    }

    // 将令牌信息挂到 request 上供后续使用
    (req as any).token = token;

    // 更新最后使用时间
    token.lastUsedAt = new Date();
    await this.tokenRepo.save(token);

    next();
  }
}
