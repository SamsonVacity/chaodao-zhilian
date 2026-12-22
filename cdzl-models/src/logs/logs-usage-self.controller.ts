import { Controller, Get, Query, Req, UnauthorizedException } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { LogsService } from './logs.service';
import { Roles } from '../common/guards/jwt-auth.guard';

/**
 * 模型用量查询（P4 统一资源中心）。
 *
 * /usage/me 只按登录 JWT 的 sub 取本人数据，调用方无法指定别人；
 * /usage/by-owner 仅供管理员按目标账号核对。两类接口都不接受 sk- 令牌。
 */
@ApiTags('模型用量')
@ApiBearerAuth()
@Controller('api/v1/models/logs')
export class LogsUsageSelfController {
  constructor(private readonly logsService: LogsService) {}

  @Get('usage/me')
  @ApiOperation({ summary: '当前登录账号的模型用量汇总与最近记录' })
  @ApiQuery({ name: 'startDate', required: false })
  @ApiQuery({ name: 'endDate', required: false })
  usageMe(@Req() req: any, @Query() query: { startDate?: string; endDate?: string }) {
    const owner = req.user?.id;
    if (typeof owner !== 'string' || !owner.trim()) throw new UnauthorizedException();
    return this.logsService.getResourceUsageByOwner({ owner, ...query });
  }

  @Get('usage/by-owner')
  @Roles('admin')
  @ApiOperation({ summary: '按指定账号核对模型用量（管理员）' })
  @ApiQuery({ name: 'owner', required: true })
  @ApiQuery({ name: 'startDate', required: false })
  @ApiQuery({ name: 'endDate', required: false })
  usageByOwner(@Query() query: { owner?: string; startDate?: string; endDate?: string }) {
    return this.logsService.getResourceUsageByOwner(query);
  }
}
