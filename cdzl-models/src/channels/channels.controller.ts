import { Controller, Get, Post, Put, Delete, Param, Body, HttpCode } from '@nestjs/common';
import { ApiTags, ApiOperation } from '@nestjs/swagger';
import { ChannelsService } from './channels.service';
import { CreateChannelDto, UpdateChannelDto } from './dto/channel.dto';

@ApiTags('渠道管理')
@Controller('api/v1/models/channels')
export class ChannelsController {
  constructor(private readonly channelsService: ChannelsService) {}

  @Get()
  @ApiOperation({ summary: '获取渠道列表' })
  findAll() {
    return this.channelsService.findAll();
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
}
