import { CanActivate, ExecutionContext, ForbiddenException, Injectable, UnauthorizedException } from '@nestjs/common';
import type { Type } from '@nestjs/common';
import { SetMetadata, UseGuards, ServiceUnavailableException } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { ServicePermission, PermissionLevel } from './entities/service-permission.entity';
import { PermissionsService } from './permissions.service';

const minimumLevel = Symbol('workshop.minimum');
const publicPreview = Symbol('workshop.publicPreview');
export const PublicWorkshopPreview = () => SetMetadata(publicPreview, true);

export type Workshop = 'drama' | 'meme';

export function workshopServiceId(app: Workshop): string | null {
  const drama = process.env.DRAMA_PERMISSION_SERVICE_ID?.trim().toLowerCase();
  const meme = process.env.MEME_PERMISSION_SERVICE_ID?.trim().toLowerCase();
  const id = app === 'drama' ? drama : app === 'meme' ? meme : undefined;
  if (!id || drama === meme || !/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(id)) return null;
  return id;
}

/** Both applications remain visible to the caller even when one binding is missing. */
export async function workshopSummary(permissions: PermissionsService, userId: string) {
  if (typeof userId !== 'string' || !userId.trim()) throw new UnauthorizedException('请先登录');
  return Promise.all((['drama', 'meme'] as const).map(async app => {
    const serviceId = workshopServiceId(app);
    if (!serviceId) return { app, configured: false, level: null, canRead: false, canWrite: false };
    const level = await permissions.getUserPermissionForService(userId, serviceId);
    return {
      app, configured: true, level,
      canRead: level !== null,
      canWrite: level === PermissionLevel.WRITE || level === PermissionLevel.ADMIN,
    };
  }));
}

/** Bind deployment-specific service UUIDs without guessing from a display name. */
export function WorkshopAccess(app: 'drama' | 'meme') {
  @Injectable()
  class BoundGuard implements CanActivate {
    private readonly permissions: PermissionsService;
    private binding?: { id: string; guard: CanActivate };

    constructor(db: DataSource) {
      this.permissions = new PermissionsService(db.getRepository(ServicePermission));
    }

    async canActivate(context: ExecutionContext): Promise<boolean> {
      if (Reflect.getMetadata(publicPreview, context.getHandler()) === true) return true;
      const id = workshopServiceId(app);
      if (!id) {
        throw new ServiceUnavailableException('工坊授权服务编号未配置或配置冲突');
      }
      // Reuse only the policy object, never a user's decision or account state.
      if (this.binding?.id !== id) {
        const Guard = workshopAccessGuard(id);
        this.binding = { id, guard: new Guard(this.permissions) };
      }
      return await this.binding.guard.canActivate(context) as boolean;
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
