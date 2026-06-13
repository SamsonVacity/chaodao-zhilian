import { Controller, Get, Post, Put, Delete, Param, Body, Query, UseGuards } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { WebhooksService } from './webhooks.service';
import { Webhook } from './webhook.entity';
import { JwtAuthGuard, Roles } from '../common/guards/jwt-auth.guard';

@ApiTags('Webhook 管理')
@Controller('api/v1/models/webhooks')
@UseGuards(JwtAuthGuard)
@ApiBearerAuth()
@Roles('admin')
export class WebhooksController {
  constructor(private readonly webhooksService: WebhooksService) {}

  @Get()
  @ApiOperation({ summary: 'Webhook 列表' })
  findAll(@Query('page') page?: string, @Query('pageSize') pageSize?: string) {
    return this.webhooksService.findAll({
      page: page ? parseInt(page) : 1,
      pageSize: pageSize ? parseInt(pageSize) : 20,
    });
  }

  @Post()
  @ApiOperation({ summary: '创建 Webhook' })
  create(@Body() dto: Partial<Webhook>) {
    return this.webhooksService.create(dto);
  }

  @Put(':id')
  @ApiOperation({ summary: '更新 Webhook' })
  update(@Param('id') id: number, @Body() dto: Partial<Webhook>) {
    return this.webhooksService.update(id, dto);
  }

  @Delete(':id')
  @ApiOperation({ summary: '删除 Webhook' })
  remove(@Param('id') id: number) {
    return this.webhooksService.remove(id);
  }

  @Post(':id/test')
  @ApiOperation({ summary: '测试 Webhook' })
  async test(@Param('id') id: number) {
    const webhook = await this.webhooksService.findOne(id);
    const events: string[] = JSON.parse(webhook.events || '[]');
    const testEvent = events[0] || 'request.success';
    await this.webhooksService.trigger(testEvent as any, {
      test: true,
      message: '这是一条测试消息',
    });
    return { success: true, message: '测试消息已发送' };
  }
}
