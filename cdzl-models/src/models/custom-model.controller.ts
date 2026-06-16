import { Controller, Get, Post, Put, Delete, Param, Body, Query, UseGuards, HttpCode } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { CustomModelService } from './custom-model.service';
import { CustomModel } from './custom-model.entity';

@ApiTags('自定义模型管理')
@Controller('api/v1/models/custom')
@UseGuards(JwtAuthGuard)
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
