import { Controller, Get, Post, Put, Delete, Param, Body, Query, HttpCode } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { CustomModelService } from './custom-model.service';
import { CustomModel } from './custom-model.entity';

@ApiTags('自定义模型管理')
@Controller('api/v1/models/custom')
@ApiBearerAuth()
export class CustomModelController {
  constructor(private readonly customModelService: CustomModelService) {}

  @Get()
  @ApiOperation({ summary: '获取自定义模型列表' })
  findAll(
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string,
    @Query('query') query?: string,
    @Query('type') type?: string,
    @Query('provider') provider?: string,
  ) {
    return this.customModelService.findAll({
      page: page ? parseInt(page) : 1,
      pageSize: pageSize ? parseInt(pageSize) : 20,
      query,
      type,
      baseUrl: provider,
    });
  }

  @Get('provider-stats')
  @ApiOperation({ summary: '获取提供商统计' })
  getProviderStats() {
    return this.customModelService.getProviderStats();
  }

  @Put('provider-label')
  @ApiOperation({ summary: '修改提供商显示名称（按 Base URL）' })
  setProviderLabel(@Body() body: { baseUrl?: string; label?: string }) {
    return this.customModelService.setProviderLabel(body?.baseUrl, body?.label);
  }

  @Get(':id')
  @ApiOperation({ summary: '获取自定义模型详情' })
  findOne(@Param('id') id: number) {
    return this.customModelService.findOne(id);
  }

  @Post()
  @ApiOperation({ summary: '创建自定义模型' })
  create(@Body() data: Partial<CustomModel>) {
    return this.customModelService.create(data);
  }

  @Put(':id')
  @ApiOperation({ summary: '更新自定义模型' })
  update(@Param('id') id: number, @Body() data: Partial<CustomModel>) {
    return this.customModelService.update(id, data);
  }

  @Delete(':id')
  @HttpCode(204)
  @ApiOperation({ summary: '删除自定义模型' })
  async remove(@Param('id') id: number) {
    await this.customModelService.remove(id);
  }

  @Put(':id/toggle')
  @ApiOperation({ summary: '切换模型状态' })
  toggleStatus(@Param('id') id: number) {
    return this.customModelService.toggleStatus(id);
  }
}
