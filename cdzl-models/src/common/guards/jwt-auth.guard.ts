import { Injectable, CanActivate, ExecutionContext, UnauthorizedException, SetMetadata } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import * as jwt from 'jsonwebtoken';

/**
 * 角色检查装饰器
 */
export const ROLES_KEY = 'roles';
export const Roles = (...roles: string[]) => SetMetadata(ROLES_KEY, roles);

/**
 * 公开路由装饰器（跳过认证）
 */
export const IS_PUBLIC_KEY = 'isPublic';
export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);

/**
 * JWT 认证守卫
 *
 * 支持两种鉴权方式：
 * - Bearer sk-xxx  → API Key 鉴权（通过 TokenAuthMiddleware）
 * - Bearer eyJhbG… → JWT 鉴权
 *
 * 用于管理 API 的认证保护
 */
@Injectable()
export class JwtAuthGuard implements CanActivate {
  private readonly jwtSecret = process.env.JWT_SECRET || '';

  constructor(private reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    // 检查是否有 @Public() 装饰器
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    const request = context.switchToHttp().getRequest();
    const authHeader = request.headers.authorization;

    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      throw new UnauthorizedException('缺少有效的授权头');
    }

    const token = authHeader.slice(7).trim();
    if (!token) {
      throw new UnauthorizedException('授权令牌为空');
    }

    // 判断是 JWT 还是 API Key
    const isJwt = token.startsWith('eyJ');

    if (isJwt) {
      // JWT 鉴权
      if (!this.jwtSecret) {
        throw new UnauthorizedException('服务配置错误，请联系管理员');
      }
      try {
        const payload = jwt.verify(token, this.jwtSecret) as any;
        request.user = {
          id: payload.sub || payload.userId || payload.id,
          username: payload.username || payload.name,
          role: payload.role || 'user',
          roleId: payload.roleId || null,
        };

        // 检查角色权限
        const requiredRoles = this.reflector.getAllAndOverride<string[]>(ROLES_KEY, [
          context.getHandler(),
          context.getClass(),
        ]);

        if (requiredRoles && requiredRoles.length > 0) {
          const userRole = request.user.role;
          if (!requiredRoles.includes(userRole) && userRole !== 'admin') {
            throw new UnauthorizedException('权限不足');
          }
        }

        return true;
      } catch (err: any) {
        if (err instanceof UnauthorizedException) throw err;
        throw new UnauthorizedException('登录已过期，请重新登录');
      }
    }

    // API Key 鉴权 — 挂载到 request，由 TokenAuthMiddleware 处理
    // 如果走到这里说明 TokenAuthMiddleware 已经验证过了
    if (request.token) {
      request.user = {
        id: request.token.linkedUserId || request.token.id,
        username: request.token.name,
        role: 'admin', // API Key 默认管理员权限
      };
      return true;
    }

    throw new UnauthorizedException('无效的授权令牌');
  }
}
