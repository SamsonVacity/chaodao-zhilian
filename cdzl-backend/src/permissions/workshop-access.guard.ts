import { CanActivate, ExecutionContext, ForbiddenException, Injectable, UnauthorizedException } from '@nestjs/common';
import type { Type } from '@nestjs/common';
import { PermissionLevel } from './entities/service-permission.entity';
import { PermissionsService } from './permissions.service';

/** Bind the service ID at registration, never from the request. Resource checks still apply. */
export function workshopAccessGuard(serviceId: string): Type<CanActivate> {
  @Injectable()
  class WorkshopAccessGuard implements CanActivate {
    constructor(private readonly permissions: PermissionsService) {}

    async canActivate(context: ExecutionContext): Promise<boolean> {
      const request = context.switchToHttp().getRequest<{ method: string; user?: { id?: string } }>();
      const owner = request.user?.id;
      if (typeof owner !== 'string' || !owner.trim()) throw new UnauthorizedException('请先登录');
      const minimum = request.method === 'GET' || request.method === 'HEAD'
        ? PermissionLevel.READ : PermissionLevel.WRITE;
      const decision = await this.permissions.check(owner, serviceId, minimum);
      if (!decision.hasAccess) throw new ForbiddenException('当前账号没有所需的应用权限');
      return true;
    }
  }
  return WorkshopAccessGuard;
}
