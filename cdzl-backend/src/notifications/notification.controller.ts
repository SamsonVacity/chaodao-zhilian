/**
 * 通知控制器
 *
 * 面向用户的接口全部走全局 JWT 守卫，且只操作 req.user 名下的数据。
 * /internal 是给同机 sidecar（cdzl-drama）回调用的：
 * 用共享令牌鉴权（INTERNAL_NOTIFY_TOKEN），令牌没配置时一律拒绝（失败关闭），
 * 绝不退化成"谁来都能塞通知"。
 */
import {
  Controller,
  Get,
  Post,
  Delete,
  Body,
  Param,
  Query,
  Req,
  Headers,
  HttpCode,
  HttpStatus,
  ServiceUnavailableException,
  BadRequestException,
  Logger,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { Public } from '../common/decorators/public.decorator';
import { NotificationService } from './notification.service';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

@ApiTags('通知')
@Controller('notifications')
export class NotificationController {
  private readonly logger = new Logger(NotificationController.name);

  constructor(private readonly svc: NotificationService) {}

  @Get()
  @ApiBearerAuth()
  @ApiOperation({ summary: '我的通知列表（分页，可只看未读）' })
  async list(
    @Req() req: any,
    @Query('page') page?: number,
    @Query('pageSize') pageSize?: number,
    @Query('unreadOnly') unreadOnly?: string,
    @Query('category') category?: string,
  ) {
    return this.svc.list(req.user?.id, {
      page: Number(page) || 1,
      pageSize: Number(pageSize) || 20,
      unreadOnly: unreadOnly === 'true' || unreadOnly === '1',
      category: category || undefined,
    });
  }

  @Get('unread-count')
  @ApiBearerAuth()
  @ApiOperation({ summary: '未读通知数' })
  async unreadCount(@Req() req: any) {
    const count = await this.svc.unreadCount(req.user?.id);
    return { count };
  }

  @Post('read-all')
  @ApiBearerAuth()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: '全部标记已读' })
  async readAll(@Req() req: any) {
    const affected = await this.svc.markAllRead(req.user?.id);
    return { updated: affected };
  }

  @Post(':id/read')
  @ApiBearerAuth()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: '标记单条已读' })
  async markRead(@Req() req: any, @Param('id') id: string) {
    await this.svc.markRead(req.user?.id, id);
    return { message: '已标记已读' };
  }

  @Delete(':id')
  @ApiBearerAuth()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: '删除一条通知' })
  async remove(@Req() req: any, @Param('id') id: string) {
    await this.svc.remove(req.user?.id, id);
    return { message: '已删除' };
  }

  // ========== 内部回调（同机服务专用） ==========

  /**
   * sidecar 任务到终态时回调这里落通知。
   * 鉴权：请求头 x-cdzl-internal-token 必须等于 INTERNAL_NOTIFY_TOKEN。
   * 环境变量没配 → 503 拒绝（失败关闭）；令牌不对 → 401。
   */
  @Public()
  @Post('internal')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: '内部回调：业务服务推送通知（共享令牌鉴权）' })
  async internal(
    @Headers('x-cdzl-internal-token') token: string,
    @Body() body: any,
  ) {
    const expected = process.env.INTERNAL_NOTIFY_TOKEN;
    if (!expected) {
      throw new ServiceUnavailableException('INTERNAL_NOTIFY_TOKEN 未配置，内部通知通道关闭');
    }
    if (!token || token !== expected) {
      throw new BadRequestException('内部令牌无效');
    }

    const userId = String(body?.userId || '');
    if (!UUID_RE.test(userId)) {
      throw new BadRequestException('userId 必须是 UUID');
    }
    const title = String(body?.title || '').slice(0, 200);
    if (!title) throw new BadRequestException('title 必填');

    const created = await this.svc.create({
      userId,
      category: String(body?.category || 'task').slice(0, 20),
      type: String(body?.type || 'system').slice(0, 50),
      level: String(body?.level || 'info').slice(0, 10),
      title,
      body: body?.body != null ? String(body.body).slice(0, 2000) : null,
      link: body?.link != null ? String(body.link).slice(0, 500) : null,
      meta: body?.meta && typeof body.meta === 'object' ? body.meta : null,
      dedupeKey: body?.dedupeKey != null ? String(body.dedupeKey).slice(0, 200) : null,
    });
    return { created: !!created, id: created?.id ?? null };
  }
}