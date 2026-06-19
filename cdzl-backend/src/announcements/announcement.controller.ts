import { Controller, Get, Post, Delete, Body, Param, Query, UseGuards, Req, ParseIntPipe } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { AnnouncementService } from './announcement.service';
import { CreateAnnouncementDto } from './dto/announcement.dto';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';

@ApiTags('公告')
@Controller('announcements')
export class AnnouncementController {
  constructor(private svc: AnnouncementService) {}

  @Get('published')
  @ApiOperation({ summary: '获取已发布公告（公开接口）' })
  async findPublished() {
    return this.svc.findPublished();
  }

  @Get('unread-count')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: '获取未读公告数' })
  async getUnreadCount(@Req() req: any) {
    const count = await this.svc.getUnreadCount(req.user?.id);
    return { count };
  }

  @Post(':id/read')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: '标记公告已读' })
  async markAsRead(@Param('id', ParseIntPipe) id: number, @Req() req: any) {
    await this.svc.markAsRead(id, req.user?.id);
    return { message: '已标记已读' };
  }

  // ========== 管理接口 ==========

  @Get('admin')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: '管理后台：公告列表' })
  async findAll(@Query() query: { page?: number; pageSize?: number; isPublished?: boolean }) {
    return this.svc.findAll(query);
  }

  @Post('admin')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: '管理后台：创建公告' })
  async create(@Body() dto: CreateAnnouncementDto) {
    return this.svc.create(dto);
  }

  @Delete('admin/:id')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: '管理后台：删除公告' })
  async remove(@Param('id', ParseIntPipe) id: number) {
    await this.svc.remove(id);
    return { message: '删除成功' };
  }
}
