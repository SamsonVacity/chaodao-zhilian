/**
 * 公告控制器
 *
 * 公告面向全体用户，发布/删除属于对外可见的变更，需留痕。
 */
import { Controller, Get, Post, Delete, Body, Param, Query, Req, ParseIntPipe } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { Public } from '../common/decorators/public.decorator';
import { AnnouncementService } from './announcement.service';
import { CreateAnnouncementDto } from './dto/announcement.dto';
import { AuditService } from '../audit/audit.service';
import { Roles } from '../common/guards/jwt-auth.guard';

@ApiTags('公告')
@Controller('announcements')
export class AnnouncementController {
  constructor(private svc: AnnouncementService, private audit: AuditService) {}

  @Public()
  @Get('published')
  @ApiOperation({ summary: '获取已发布公告（公开接口）' })
  async findPublished() {
    return this.svc.findPublished();
  }

  @Get('unread-count')
  @ApiBearerAuth()
  @ApiOperation({ summary: '获取未读公告数' })
  async getUnreadCount(@Req() req: any) {
    const count = await this.svc.getUnreadCount(req.user?.id);
    return { count };
  }

  @Post(':id/read')
  @ApiBearerAuth()
  @ApiOperation({ summary: '标记公告已读' })
  async markAsRead(@Param('id', ParseIntPipe) id: number, @Req() req: any) {
    await this.svc.markAsRead(id, req.user?.id);
    return { message: '已标记已读' };
  }

  // ========== 管理接口 ==========

  @Get('admin')
  @Roles('admin', 'maintainer')
  @ApiBearerAuth()
  @ApiOperation({ summary: '管理后台：公告列表' })
  async findAll(@Query() query: { page?: number; pageSize?: number; isPublished?: boolean }) {
    return this.svc.findAll(query);
  }

  @Post('admin')
  @Roles('admin', 'maintainer')
  @ApiBearerAuth()
  @ApiOperation({ summary: '管理后台：创建公告' })
  async create(@Body() dto: CreateAnnouncementDto, @Req() req: any) {
    const result = await this.svc.create(dto);
    await this.audit.log({
      action: 'create',
      resource: 'announcement',
      resourceId: String((result as any)?.id ?? ''),
      targetName: (result as any)?.title,
      after: {
        title: (result as any)?.title,
        isPublished: (result as any)?.isPublished,
        commitRange: (result as any)?.commitRange,
      },
    }).catch(() => {});
    return result;
  }

  @Delete('admin/:id')
  @Roles('admin', 'maintainer')
  @ApiBearerAuth()
  @ApiOperation({ summary: '管理后台：删除公告' })
  async remove(@Param('id', ParseIntPipe) id: number, @Req() req: any) {
    // 删之前留标题，否则事后只能看到一串数字 ID
    const before = await this.svc.findOne(id).catch(() => null);
    await this.svc.remove(id);
    await this.audit.log({
      action: 'delete',
      resource: 'announcement',
      resourceId: String(id),
      targetName: (before as any)?.title,
      severity: 'high',
      before: (before as any)?.title ? { title: (before as any).title } : null,
    }).catch(() => {});
    return { message: '删除成功' };
  }
}
