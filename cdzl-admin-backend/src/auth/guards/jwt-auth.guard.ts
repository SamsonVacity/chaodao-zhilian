/**
 * JWT 认证守卫
 *
 * 功能：拦截请求，验证 Authorization 头中的 Bearer Token
 * 未通过认证时抛出 401 UnauthorizedException
 */
import { Injectable, ExecutionContext, UnauthorizedException } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { Reflector } from '@nestjs/core';
import { IS_PUBLIC_KEY } from '../decorators/public.decorator';

@Injectable()
export class JwtAuthGuard extends AuthGuard('jwt') {
  constructor(private reflector: Reflector) {
    super();
  }

  canActivate(context: ExecutionContext) {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;
    return super.canActivate(context);
  }

  /** 认证失败时抛出统一错误信息 */
  handleRequest(err: any, user: any) {
    if (err || !user) throw err || new UnauthorizedException('请先登录');
    return user;
  }
}
