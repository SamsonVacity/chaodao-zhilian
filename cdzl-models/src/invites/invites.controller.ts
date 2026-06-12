import { Controller, Get, Post, Delete, Param, Body, Query } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiQuery } from '@nestjs/swagger';
import { InvitesService } from './invites.service';

@ApiTags('邀请管理')
@Controller('api/v1/models/invites')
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
  @ApiOperation({ summary: '生成邀请码' })
  generate(
    @Body('creatorId') creatorId: number,
    @Body('reward') reward?: number,
    @Body('newUserReward') newUserReward?: number,
  ) {
    return this.invitesService.generate(creatorId, reward, newUserReward);
  }

  @Post('redeem')
  @ApiOperation({ summary: '兑换邀请码' })
  redeem(@Body('code') code: string, @Body('userId') userId: number) {
    return this.invitesService.redeem(code, userId);
  }

  @Get('stats')
  @ApiOperation({ summary: '邀请统计' })
  getStatsAll() {
    return this.invitesService.getStats(0);
  }

  @Get('stats/:creatorId')
  @ApiOperation({ summary: '邀请统计（按创建者）' })
  getStatsByCreator(@Param('creatorId') creatorId: number) {
    return this.invitesService.getStats(creatorId);
  }

  @Delete(':id')
  @ApiOperation({ summary: '删除邀请' })
  remove(@Param('id') id: number) {
    return this.invitesService.remove(id);
  }
}
