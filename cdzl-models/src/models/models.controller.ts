import { Controller, Get, Param, Query, UseGuards } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiQuery, ApiBearerAuth } from '@nestjs/swagger';
import { ModelsService } from './models.service';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';

/**
 * @deprecated 此 Controller 已废弃，所有功能已迁移到 CustomModelController (/api/v1/models/custom)。
 * 保留仅为向后兼容，新代码请使用 CustomModelController。
 */
@ApiTags('模型管理 (已废弃)')
@Controller('api/v1/models/models')
@UseGuards(JwtAuthGuard)
@ApiBearerAuth()
export class ModelsController {
  constructor(
    private readonly modelsService: ModelsService,
  ) {}

  @Get()
  @ApiOperation({ summary: '获取模型列表' })
  @ApiQuery({ name: 'type', required: false, description: '按类型筛选' })
  @ApiQuery({ name: 'provider', required: false, description: '按提供商筛选' })
  @ApiQuery({ name: 'page', required: false, description: '页码' })
  @ApiQuery({ name: 'pageSize', required: false, description: '每页数量' })
  @ApiQuery({ name: 'query', required: false, description: '搜索关键词' })
  findAll(
    @Query('type') type?: string,
    @Query('provider') provider?: string,
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string,
    @Query('query') query?: string,
  ) {
    return this.modelsService.findAll({
      type,
      provider,
      page: page ? parseInt(page) : 1,
      pageSize: pageSize ? parseInt(pageSize) : 10,
      query,
    });
  }

  @Get('providers')
  @ApiOperation({ summary: '获取提供商列表' })
  getProviders() {
    return this.modelsService.getProviders();
  }

  @Get('provider-stats')
  @ApiOperation({ summary: '获取提供商统计（含数量）' })
  getProviderStats() {
    return this.modelsService.getProviderStats();
  }

  @Get(':id')
  @ApiOperation({ summary: '获取模型详情' })
  findOne(@Param('id') id: number) {
    return this.modelsService.findOne(id);
  }
}
