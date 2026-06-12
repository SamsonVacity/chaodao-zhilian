import { Controller, Get, Post, Put, Delete, Param, Body, HttpCode, Query, NotFoundException } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiQuery } from '@nestjs/swagger';
import { TokensService } from './tokens.service';
import { CreateTokenDto, UpdateTokenDto } from './dto/token.dto';

@ApiTags('令牌管理')
@Controller('api/v1/models/tokens')
export class TokensController {
  constructor(private readonly tokensService: TokensService) {}

  @Get()
  @ApiOperation({ summary: '令牌列表' })
  @ApiQuery({ name: 'page', required: false })
  @ApiQuery({ name: 'pageSize', required: false })
  @ApiQuery({ name: 'query', required: false, description: '搜索关键词' })
  findAll(
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string,
    @Query('query') query?: string,
  ) {
    return this.tokensService.findAll({
      page: page ? parseInt(page) : 1,
      pageSize: pageSize ? parseInt(pageSize) : 20,
      query,
    });
  }

  @Post()
  @ApiOperation({ summary: '创建令牌' })
  create(@Body() dto: CreateTokenDto) {
    return this.tokensService.create(dto);
  }

  @Put(':id')
  @ApiOperation({ summary: '更新令牌' })
  update(@Param('id') id: number, @Body() dto: UpdateTokenDto) {
    return this.tokensService.update(id, dto);
  }

  @Delete(':id')
  @HttpCode(204)
  @ApiOperation({ summary: '删除令牌' })
  async remove(@Param('id') id: number) {
    await this.tokensService.remove(id);
  }

  @Get(':id/balance')
  @ApiOperation({ summary: '查询令牌余额和配额' })
  async getBalance(@Param('id') id: number) {
    const token = await this.tokensService.findOne(id);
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
    @Param('id') id: number,
    @Body('amount') amount: number,
  ) {
    if (!amount || amount <= 0) {
      throw new NotFoundException('充值金额必须大于 0');
    }
    const token = await this.tokensService.findOne(id);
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
