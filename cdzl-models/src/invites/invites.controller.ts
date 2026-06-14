import { Controller, Get, Post, Delete, Param, Body, Query, Req, UseGuards } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiQuery, ApiBearerAuth } from '@nestjs/swagger';
import { InvitesService } from './invites.service';
import { JwtAuthGuard, Roles } from '../common/guards/jwt-auth.guard';

@ApiTags('邀请管理')
@Controller('api/v1/models/invites')
@UseGuards(JwtAuthGuard)
@ApiBearerAuth()
@Roles('admin', 'maintainer')
export class InvitesController {
  constructor(private readonly invitesService: InvitesService) {}

  @Get()
  @ApiOperation({ summary: '邀请列表' })
  @ApiQuery({ name: 'page', required: false })
  @ApiQuery({ name: 'pageSize', required: false })
  @ApiQuery({ name: 'creatorId', required: false })
  findAll(
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string,
    @Query('creatorId') creatorId?: string,
  ) {
    return this.invitesService.findAll({
      page: page ? parseInt(page) : 1,
      pageSize: pageSize ? parseInt(pageSize) : 20,
      creatorId: creatorId ? parseInt(creatorId) : undefined,
    });
  }

  @Post()
  @ApiOperation({ summary: '生成邀请码（单个）' })
  generate(
    @Req() req: any,
    @Body('creatorId') creatorId?: number,
    @Body('reward') reward?: number,
    @Body('newUserReward') newUserReward?: number,
  ) {
    const uid = creatorId || req.user?.id || 0;
    return this.invitesService.generate(uid, reward, newUserReward);
  }

  @Post('generate')
  @ApiOperation({ summary: '批量生成邀请码' })
  async batchGenerate(
    @Req() req: any,
    @Body('count') count: number,
    @Body('reward') reward?: number,
    @Body('remark') _remark?: string,
  ) {
    const creatorId = req.user?.id || 0;
    const results: any[] = [];
    const loopCount = Math.min(Math.max(count || 1, 1), 100);
    for (let i = 0; i < loopCount; i++) {
      const invite = await this.invitesService.generate(creatorId, reward);
      results.push(invite);
    }
    return { data: results, count: results.length };
  }

  @Post('redeem')
  @ApiOperation({ summary: '兑换邀请码' })
  redeem(@Body('code') code: string, @Body('userId') userId: number) {
    return this.invitesService.redeem(code, userId);
  }

  @Get('stats')
  @ApiOperation({ summary: '邀请统计' })
  async getStatsAll(@Req() req: any) {
    const userId = req.user?.id || 0;
    const isAdmin = req.user?.role === 'admin' || req.user?.role === 'maintainer';
    const creatorId = isAdmin ? 0 : userId;
    const base = await this.invitesService.getStats(creatorId);
    return {
      totalCodes: base.total,
      totalInvited: base.used,
      totalReward: 0,
    };
  }

  @Get('stats/:creatorId')
  @ApiOperation({ summary: '邀请统计（按创建者）' })
  async getStatsByCreator(@Param('creatorId') creatorId: number) {
    const base = await this.invitesService.getStats(creatorId);
    return {
      totalCodes: base.total,
      totalInvited: base.used,
      totalReward: 0,
    };
  }

  @Delete(':id')
  @ApiOperation({ summary: '删除邀请' })
  remove(@Param('id') id: number) {
    return this.invitesService.remove(id);
  }
}
