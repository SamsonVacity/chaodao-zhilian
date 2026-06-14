import { Controller, Get, Post, Put, Delete, Param, Body, HttpCode, Query, NotFoundException, UseGuards, Req } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiQuery, ApiBearerAuth } from '@nestjs/swagger';
import { TokensService } from './tokens.service';
import { CreateTokenDto, UpdateTokenDto } from './dto/token.dto';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';

@ApiTags('令牌管理')
@Controller('api/v1/models/tokens')
@UseGuards(JwtAuthGuard)
@ApiBearerAuth()
export class TokensController {
  constructor(private readonly tokensService: TokensService) {}

  @Get()
  @ApiOperation({ summary: '令牌列表' })
  @ApiQuery({ name: 'page', required: false })
  @ApiQuery({ name: 'pageSize', required: false })
  @ApiQuery({ name: 'query', required: false, description: '搜索关键词' })
  @ApiQuery({ name: 'linkedUserId', required: false, description: '关联用户 UUID' })
  findAll(
    @Req() req: any,
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string,
    @Query('query') query?: string,
    @Query('linkedUserId') linkedUserId?: string,
  ) {
    // 用户隔离：普通用户只能看到自己的令牌
    const user = req.user;
    const is_admin = user?.role === 'admin' || user?.role === 'maintainer';
    
    // 如果不是管理员，强制使用当前用户的 ID
    const filterUserId = is_admin ? linkedUserId : (user?.id || linkedUserId);
    
    return this.tokensService.findAll({
      page: page ? parseInt(page) : 1,
      pageSize: pageSize ? parseInt(pageSize) : 20,
      query,
      linkedUserId: filterUserId,
    });
  }

  @Post()
  @ApiOperation({ summary: '创建令牌' })
  async create(@Req() req: any, @Body() dto: CreateTokenDto) {
    // 自动关联当前用户
    const user = req.user;
    if (user?.id && !dto.linkedUserId) {
      dto.linkedUserId = String(user.id);
    }
    if (user?.role && !dto.linkedUserRole) {
      dto.linkedUserRole = user.role;
    }
    return this.tokensService.create(dto);
  }

  @Put(':id')
  @ApiOperation({ summary: '更新令牌' })
  async update(@Req() req: any, @Param('id') id: number, @Body() dto: UpdateTokenDto) {
    // 用户隔离：检查令牌归属
    const user = req.user;
    const is_admin = user?.role === 'admin' || user?.role === 'maintainer';
    
    if (!is_admin) {
      const token = await this.tokensService.findOne(id);
      if (token.linkedUserId && token.linkedUserId !== String(user?.id)) {
        throw new NotFoundException('令牌不存在');
      }
    }
    
    return this.tokensService.update(id, dto);
  }

  @Delete(':id')
  @HttpCode(204)
  @ApiOperation({ summary: '删除令牌' })
  async remove(@Req() req: any, @Param('id') id: number) {
    // 用户隔离：检查令牌归属
    const user = req.user;
    const is_admin = user?.role === 'admin' || user?.role === 'maintainer';
    
    if (!is_admin) {
      const token = await this.tokensService.findOne(id);
      if (token.linkedUserId && token.linkedUserId !== String(user?.id)) {
        throw new NotFoundException('令牌不存在');
      }
    }
    
    await this.tokensService.remove(id);
  }

  @Get('balance')
  @ApiOperation({ summary: '总余额概览' })
  async getOverallBalance(@Req() req: any) {
    // 用户隔离：普通用户只看自己的余额
    const user = req.user;
    const is_admin = user?.role === 'admin' || user?.role === 'maintainer';
    const filterUserId = is_admin ? undefined : user?.id;
    
    const tokens = await this.tokensService.findAll({ page: 1, pageSize: 1000, linkedUserId: filterUserId });
    let totalRemain = 0;
    let totalUsed = 0;
    let totalDailyUsed = 0;
    let totalMonthlyUsed = 0;
    for (const t of tokens.data) {
      totalRemain += t.remainQuota || 0;
      totalUsed += t.usedQuota || 0;
      totalDailyUsed += t.dailyUsed || 0;
      totalMonthlyUsed += t.monthlyUsed || 0;
    }
    return { totalRemain, totalUsed, totalDailyUsed, totalMonthlyUsed };
  }

  @Get('usage')
  @ApiOperation({ summary: '令牌使用量' })
  async getUsage(@Req() req: any) {
    // 用户隔离：普通用户只看自己的使用量
    const user = req.user;
    const is_admin = user?.role === 'admin' || user?.role === 'maintainer';
    const filterUserId = is_admin ? undefined : user?.id;
    
    const tokens = await this.tokensService.findAll({ page: 1, pageSize: 1000, linkedUserId: filterUserId });
    let totalUsed = 0;
    for (const t of tokens.data) {
      totalUsed += t.usedQuota || 0;
    }
    return { totalUsed };
  }

  @Get('usage-history')
  @ApiOperation({ summary: '使用历史' })
  async getUsageHistory(@Query('range') range?: string) {
    return { data: [], range: range || '7d' };
  }

  @Get(':id/balance')
  @ApiOperation({ summary: '查询令牌余额和配额' })
  async getBalance(@Req() req: any, @Param('id') id: number) {
    // 用户隔离：检查令牌归属
    const user = req.user;
    const is_admin = user?.role === 'admin' || user?.role === 'maintainer';
    
    const token = await this.tokensService.findOne(id);
    if (!is_admin && token.linkedUserId && token.linkedUserId !== String(user?.id)) {
      throw new NotFoundException('令牌不存在');
    }
    
    return {
      id: token.id,
      name: token.name,
      unlimitedQuota: token.unlimitedQuota,
      remainQuota: token.remainQuota,
      usedQuota: token.usedQuota,
      dailyQuota: token.dailyQuota,
      dailyUsed: token.dailyUsed,
      monthlyQuota: token.monthlyQuota,
      monthlyUsed: token.monthlyUsed,
    };
  }

  @Post(':id/recharge')
  @ApiOperation({ summary: '充值令牌额度' })
  async recharge(
    @Req() req: any,
    @Param('id') id: number,
    @Body('amount') amount: number,
  ) {
    if (!amount || amount <= 0) {
      throw new NotFoundException('充值金额必须大于 0');
    }
    
    // 用户隔离：检查令牌归属
    const user = req.user;
    const is_admin = user?.role === 'admin' || user?.role === 'maintainer';
    
    const token = await this.tokensService.findOne(id);
    if (!is_admin && token.linkedUserId && token.linkedUserId !== String(user?.id)) {
      throw new NotFoundException('令牌不存在');
    }
    
    token.remainQuota += amount;
    token.unlimitedQuota = false;
    if (token.status === 4) token.status = 1;
    await this.tokensService.update(id, {
      remainQuota: token.remainQuota,
      unlimitedQuota: false,
      status: token.status,
    });
    return { id: token.id, name: token.name, remainQuota: token.remainQuota, message: `充值 ${amount} 成功` };
  }
}
