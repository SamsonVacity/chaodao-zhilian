import { Controller, Get, Post, Put, Delete, Param, Body, HttpCode, Query } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiQuery, ApiBearerAuth } from '@nestjs/swagger';
import { ChannelsService } from './channels.service';
import { CreateChannelDto, UpdateChannelDto } from './dto/channel.dto';
import { Roles } from '../common/guards/jwt-auth.guard';

@ApiTags('渠道管理')
@Controller('api/v1/models/channels')
@ApiBearerAuth()
@Roles('admin', 'maintainer')
export class ChannelsController {
  constructor(private readonly channelsService: ChannelsService) {}

  @Get()
  @ApiOperation({ summary: '获取渠道列表' })
  @ApiQuery({ name: 'page', required: false })
  @ApiQuery({ name: 'pageSize', required: false })
  @ApiQuery({ name: 'query', required: false })
  findAll(@Query('page') page?: number, @Query('pageSize') pageSize?: number, @Query('query') query?: string) {
    return this.channelsService.findAll({ page, pageSize, query });
  }

  @Get(':id')
  @ApiOperation({ summary: '获取渠道详情' })
  findOne(@Param('id') id: number) {
    return this.channelsService.findOne(id);
  }

  @Post()
  @ApiOperation({ summary: '创建渠道' })
  create(@Body() dto: CreateChannelDto) {
    return this.channelsService.create(dto);
  }

  @Put(':id')
  @ApiOperation({ summary: '更新渠道' })
  update(@Param('id') id: number, @Body() dto: UpdateChannelDto) {
    return this.channelsService.update(id, dto);
  }

  @Delete(':id')
  @HttpCode(204)
  @ApiOperation({ summary: '删除渠道' })
  async remove(@Param('id') id: number) {
    await this.channelsService.remove(id);
  }

  @Post(':id/test')
  @ApiOperation({ summary: '测试渠道连接' })
  testConnection(@Param('id') id: number) {
    return this.channelsService.testConnection(id);
  }

  @Post('fetch-models')
  @ApiOperation({ summary: '从上游 GET /v1/models 拉取模型清单（不落库）' })
  fetchModels(
    @Body() body: { channelId?: number; baseUrl?: string; type?: string; key?: string },
  ) {
    return this.channelsService.fetchUpstreamModels(body || {});
  }

  @Post('test-all')
  @ApiOperation({ summary: '批量测试所有渠道' })
  testAll() {
    return this.channelsService.testAll();
  }
}
