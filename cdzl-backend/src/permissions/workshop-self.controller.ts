import { Controller, Get, Header, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation } from '@nestjs/swagger';
import { auditAls } from '../audit/audit-context';
import { Logger } from '@nestjs/common';
import { BadRequestException, Body, Param, ParseUUIDPipe, Put, ServiceUnavailableException, UnauthorizedException } from '@nestjs/common';
import { Roles } from '../common/guards/jwt-auth.guard';
import { PermissionsService } from './permissions.service';
import { PermissionLevel } from './entities/service-permission.entity';
import { workshopServiceId, workshopSummary } from './workshop-access.guard';

@ApiBearerAuth()
@Controller('permissions/me')
export class WorkshopSelfController {
  constructor(private readonly permissions: PermissionsService) {}

  @Get('workshops')
  @Header('Cache-Control', 'private, no-store')
  @ApiOperation({ summary: '查询当前账号的工坊访问权限' })
  async workshops(@Req() req: { user?: { id?: string } }) {
    return workshopSummary(this.permissions, req.user?.id ?? '');
  }
}

/** Administrators see the same effective permissions as the account, not its private resources. */
@ApiBearerAuth()
@Roles('admin')
@Controller('admin/workshop-access')
export class WorkshopAdminController {
  private readonly audit = new Logger('WorkshopGrant');
  constructor(private readonly permissions: PermissionsService) {}

  @Get(':userId')
  @Header('Cache-Control', 'private, no-store')
  @ApiOperation({ summary: '核对指定账号当前生效的工坊权限' })
  async workshops(@Param('userId', new ParseUUIDPipe()) userId: string) {
    return workshopSummary(this.permissions, userId);
  }

  @Put(':userId/:app')
  @Header('Cache-Control', 'private, no-store')
  @ApiOperation({ summary: '调整工坊授权，显式传入 null 撤销' })
  async setAccess(
    @Param('userId', new ParseUUIDPipe()) userId: string,
    @Param('app') app: string,
    @Body() body: { level?: PermissionLevel | null },
    @Req() req: { user?: { id?: string } },
  ) {
    const actor = req.user?.id;
    if (typeof actor !== 'string' || !actor.trim()) throw new UnauthorizedException('请先登录');
    if (app !== 'drama' && app !== 'meme') throw new BadRequestException('未知工坊');
    if (!body || Object.keys(body).length !== 1 || !Object.prototype.hasOwnProperty.call(body, 'level')) {
      throw new BadRequestException('请明确指定授权等级或撤销');
    }
    const serviceId = workshopServiceId(app);
    if (!serviceId) throw new ServiceUnavailableException('工坊授权服务编号未配置或配置冲突');
    const level = body.level;
    if (level !== null && (level === undefined || !Object.values(PermissionLevel).includes(level))) {
      throw new BadRequestException('无效的权限等级');
    }
    // The global request interceptor passes these annotations to AuditService.persistFromRequest.
    const ctx = auditAls.getStore();
    let previous: PermissionLevel | null = null;
    const annotate = (outcome: 'snapshot_error' | 'write_error' | 'write_completed') => {
      if (!ctx) return;
      ctx.meta = {
        ...ctx.meta, userId: actor, resource: 'permission', resourceId: userId, targetName: app,
        action: level === null ? 'revoke' : outcome !== 'snapshot_error' && previous === null ? 'create' : 'update',
        before: outcome === 'snapshot_error' ? null : { level: previous },
        after: outcome === 'write_completed' ? { level } : null,
        details: {
          app, serviceId, targetUserId: userId, requestedLevel: level,
          outcome,
        },
      };
      ctx.hasBusinessLog = true;
    };
    if (ctx) {
      try {
        previous = await this.permissions.storedLevel(userId, serviceId);
      } catch {
        annotate('snapshot_error');
        throw new ServiceUnavailableException('无法核对原授权，本次未提交');
      }
    }
    const event = { action: level === null ? 'workshop.revoke' : 'workshop.grant', actor, userId, app, serviceId, level };
    try {
      if (level === null) {
        await this.permissions.revoke(userId, serviceId);
      } else {
        await this.permissions.upsert(userId, serviceId, level, actor);
      }
    } catch (error) {
      annotate('write_error');
      this.audit.warn({ ...event, outcome: 'write_error' });
      throw error;
    }
    // Record the write even if the subsequent effective-access read fails.
    annotate('write_completed');
    this.audit.log({ ...event, outcome: 'write_completed' });
    return workshopSummary(this.permissions, userId);
  }
}
