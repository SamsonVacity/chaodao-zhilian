import { Controller, Get, Param, Query } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiQuery } from '@nestjs/swagger';
import { ModelsService } from './models.service';

@ApiTags('模型管理')
@Controller('api/v1/models/models')
export class ModelsController {
  constructor(
    private readonly modelsService: ModelsService,
  ) {}

  @Get()
  @ApiOperation({ summary: '获取模型列表' })
  @ApiQuery({ name: 'type', required: false, description: '按类型筛选' })
  @ApiQuery({ name: 'provider', required: false, description: '按提供商筛选' })
  findAll(
    @Query('type') type?: string,
    @Query('provider') provider?: string,
  ) {
    return this.modelsService.findAll({ type, provider });
  }

  @Get('providers')
  @ApiOperation({ summary: '获取提供商列表' })
  getProviders() {
    return this.modelsService.getProviders();
  }

  @Get(':id')
  @ApiOperation({ summary: '获取模型详情' })
  findOne(@Param('id') id: number) {
    return this.modelsService.findOne(id);
  }
}
