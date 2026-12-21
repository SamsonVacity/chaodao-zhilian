import { CanActivate, ExecutionContext, ForbiddenException, Injectable, UnauthorizedException } from '@nestjs/common';
import type { Type } from '@nestjs/common';
import { SetMetadata, UseGuards, ServiceUnavailableException } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { ServicePermission, PermissionLevel } from './entities/service-permission.entity';
import { PermissionsService } from './permissions.service';

const minimumLevel = Symbol('workshop.minimum');
const publicPreview = Symbol('workshop.publicPreview');
export const PublicWorkshopPreview = () => SetMetadata(publicPreview, true);

/** Bind deployment-specific service UUIDs without guessing from a display name. */
export function WorkshopAccess(app: 'drama' | 'meme') {
  @Injectable()
  class BoundGuard implements CanActivate {
    constructor(private readonly db: DataSource) {}

    async canActivate(context: ExecutionContext): Promise<boolean> {
      if (Reflect.getMetadata(publicPreview, context.getHandler()) === true) return true;
      const drama = process.env.DRAMA_PERMISSION_SERVICE_ID?.trim();
      const meme = process.env.MEME_PERMISSION_SERVICE_ID?.trim();
      const id = app === 'drama' ? drama : meme;
      if (!id || !/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(id) ||
          drama?.toLowerCase() === meme?.toLowerCase()) {
        throw new ServiceUnavailableException('工坊授权服务编号未配置或配置冲突');
      }
      const Guard = workshopAccessGuard(id.toLowerCase());
      const permissions = new PermissionsService(this.db.getRepository(ServicePermission));
      return await new Guard(permissions).canActivate(context) as boolean;
    }
  }
  return UseGuards(BoundGuard);
}

/** Override verb defaults for a business operation, not its resource ownership. */
export function WorkshopMinimum(level: PermissionLevel): MethodDecorator {
  return SetMetadata(minimumLevel, level);
}

/** Bind the service ID at registration, never from the request. Resource checks still apply. */
export function workshopAccessGuard(serviceId: string): Type<CanActivate> {
  @Injectable()
  class WorkshopAccessGuard implements CanActivate {
    constructor(private readonly permissions: PermissionsService) {}

    async canActivate(context: ExecutionContext): Promise<boolean> {
      const request = context.switchToHttp().getRequest<{ method: string; user?: { id?: string } }>();
      const owner = request.user?.id;
      if (typeof owner !== 'string' || !owner.trim()) throw new UnauthorizedException('请先登录');
      const handler = context.getHandler?.();
      const override = handler && Reflect.getMetadata(minimumLevel, handler);
      const fallback = request.method === 'GET' || request.method === 'HEAD'
        ? PermissionLevel.READ : PermissionLevel.WRITE;
      const minimum = override === undefined ? fallback : override;
      if (!Object.values(PermissionLevel).includes(minimum)) {
        throw new ForbiddenException('无效的应用操作等级');
      }
      const decision = await this.permissions.check(owner, serviceId, minimum);
      if (!decision.hasAccess) throw new ForbiddenException('当前账号没有所需的应用权限');
      return true;
    }
  }
  return WorkshopAccessGuard;
}
