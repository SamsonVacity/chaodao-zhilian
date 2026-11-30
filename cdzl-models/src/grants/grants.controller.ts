import { Controller, Get, Post, Delete, Param, Body, Req, Query } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiParam, ApiBearerAuth } from '@nestjs/swagger';
import { GrantsService } from './grants.service';

@ApiTags('令牌授权')
@Controller('api/v1/models/grants')
@ApiBearerAuth()
export class GrantsController {
  constructor(private readonly grantsService: GrantsService) {}

  @Get('targets')
  @ApiOperation({ summary: '可授权的应用目标清单（含当前授权状态）' })
  async listTargets() {
    return { data: await this.grantsService.listTargets() };
  }

  @Get()
  @ApiOperation({ summary: '授权记录列表' })
  async findAll(
    @Query('tokenId') tokenId?: string,
    @Query('targetKey') targetKey?: string,
    @Query('status') status?: string,
  ) {
    const data = await this.grantsService.findAll({
      tokenId: tokenId ? parseInt(tokenId) : undefined,
      targetKey,
      status,
    });
    return { data, total: data.length };
  }

  @Post('token/:tokenId')
  @ApiOperation({ summary: '把令牌授权给某个应用服务（自动写入配置并生效）' })
  @ApiParam({ name: 'tokenId', description: '令牌 ID' })
  async apply(
    @Param('tokenId') tokenId: string,
    @Body() body: { target: string; model?: string; base_url?: string; provider?: string },
    @Req() req: any,
  ) {
    const grant = await this.grantsService.apply(parseInt(tokenId), body, req.user);
    return { data: grant };
  }

  @Delete(':id')
  @ApiOperation({ summary: '撤销授权（清理目标侧配置）' })
  @ApiParam({ name: 'id', description: '授权记录 ID' })
  async revoke(@Param('id') id: string, @Req() req: any) {
    const grant = await this.grantsService.revoke(parseInt(id), req.user);
    return { data: grant };
  }
}
