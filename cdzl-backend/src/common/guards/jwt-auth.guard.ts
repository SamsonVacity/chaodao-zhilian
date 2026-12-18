import { Injectable, ExecutionContext, SetMetadata, Logger, UnauthorizedException } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { Reflector } from '@nestjs/core';
import { randomUUID } from 'node:crypto';
import { IS_PUBLIC_KEY } from '../decorators/public.decorator';
import { AuditService } from '../../audit/audit.service';
import { getClientIp } from '../utils/ip.util';
import { TokenBlacklist } from '../../auth/token-blacklist';

/**
 * 角色检查装饰器
 * 用于检查用户是否具有指定角色
 */
export const ROLES_KEY = 'roles';
export const Roles = (...roles: string[]) => SetMetadata(ROLES_KEY, roles);

@Injectable()
export class JwtAuthGuard extends AuthGuard('jwt') {
  private readonly logger = new Logger(JwtAuthGuard.name);

  constructor(
    private reflector: Reflector,
    private audit: AuditService,
    private blacklist: TokenBlacklist,
  ) {
    super();
  }

  canActivate(context: ExecutionContext) {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    if (isPublic) {
      return true;
    }

    const request = context.switchToHttp().getRequest<any>();
    const authHeader = request?.headers?.authorization || '';
    const token = authHeader.startsWith('Bearer ')
      ? authHeader.slice(7).trim()
      : this.getCookieToken(request?.headers?.cookie);
    if (token && this.blacklist.isBlacklisted(token)) {
      throw new UnauthorizedException('令牌已吊销');
    }

    return super.canActivate(context);
  }

  private getCookieToken(cookieHeader?: string): string | null {
    if (!cookieHeader) return null;
    for (const part of cookieHeader.split(';')) {
      const eq = part.indexOf('=');
      if (eq >= 0 && part.slice(0, eq).trim() === 'auth_token') {
        try {
          return decodeURIComponent(part.slice(eq + 1).trim());
        } catch {
          return part.slice(eq + 1).trim();
        }
      }
    }
    return null;
  }

  /**
   * 鉴权失败时留痕。
   *
   * 这里有个关键取舍：只记录「带了 token 但校验不过」的请求。
   * 前端 token 过期会天然产生大量无 token 的 401，那些记下来只是噪音；
   * 而「伪造/篡改/重放 token」才是真正的攻击信号，必须留证据。
   *
   * 守卫执行早于拦截器，所以这条记录不走 AsyncLocalStorage，直接落库。
   */
  handleRequest(err: any, user: any, info: any, context: ExecutionContext, status?: any) {
    if ((err || !user) && context?.getType?.() === 'http') {
      try {
        const req: any = context.switchToHttp().getRequest();
        const authHeader: string = req?.headers?.authorization || '';
        if (authHeader) {
          const path = (req.originalUrl || req.url || '').split('?')[0];
          void this.audit
            .write({
              userId: null,
              operatorName: '未知/伪造令牌',
              action: 'access_denied',
              resource: 'auth',
              severity: 'high',
              status: 'failure',
              method: req.method,
              path,
              statusCode: status || 401,
              errorMessage: String(info?.message || info || err?.message || '令牌校验失败').slice(0, 500),
              ip: getClientIp(req),
              userAgent: (req.headers?.['user-agent'] || '').slice(0, 500) || null,
              source: 'web',
              requestId: randomUUID(),
              details: {
                tokenPrefix: authHeader.slice(0, 16) + '…',
                reason: info?.name || null,
              },
            } as any)
            .catch(() => {});
        }
      } catch (e: any) {
        this.logger.warn(`记录鉴权失败日志出错: ${e?.message}`);
      }
    }

    return super.handleRequest(err, user, info, context as any, status as any);
  }
}
