import { Controller, Get, Post, Put, Delete, Param, Body, Query, UseGuards } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth, ApiQuery } from '@nestjs/swagger';
import { ModelApiKeysService } from './model-api-keys.service';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { ModelApiKey } from './model-api-key.entity';

@ApiTags('模型 API Key 管理')
@Controller('model-api-keys')
@UseGuards(JwtAuthGuard)
@ApiBearerAuth()
export class ModelApiKeysController {
  constructor(private readonly service: ModelApiKeysService) {}

  @Get()
  @ApiOperation({ summary: '获取所有模型 API Key' })
  @ApiQuery({ name: 'providerName', required: false })
  @ApiQuery({ name: 'serviceId', required: false })
  @ApiQuery({ name: 'isActive', required: false })
  async findAll(
    @Query('providerName') providerName?: string,
    @Query('serviceId') serviceId?: string,
    @Query('isActive') isActive?: string,
  ) {
    return this.service.findAll({
      providerName,
      serviceId,
      isActive: isActive !== undefined ? isActive === 'true' : undefined,
    });
  }

  @Get(':id')
  @ApiOperation({ summary: '获取单个模型 API Key' })
  async findOne(@Param('id') id: string) {
    return this.service.findById(id);
  }

  @Post()
  @ApiOperation({ summary: '创建模型 API Key' })
  async create(@Body() dto: Partial<ModelApiKey>) {
    return this.service.create(dto);
  }

  @Put(':id')
  @ApiOperation({ summary: '更新模型 API Key' })
  async update(@Param('id') id: string, @Body() dto: Partial<ModelApiKey>) {
    return this.service.update(id, dto);
  }

  @Delete(':id')
  @ApiOperation({ summary: '删除模型 API Key' })
  async delete(@Param('id') id: string) {
    return this.service.delete(id);
  }

  @Post(':id/toggle')
  @ApiOperation({ summary: '启用/禁用模型 API Key' })
  async toggle(@Param('id') id: string, @Body('isActive') isActive: boolean) {
    return this.service.toggleActive(id, isActive);
  }

  /**
   * 内部 API：子服务获取自己被分配的 Key
   * 通过 X-Service-Id 和 X-Service-Token 认证，不走用户 JWT
   */
  @Get('internal/keys-for-service')
  @ApiOperation({ summary: '【内部】子服务获取被分配的模型 Key' })
  @ApiQuery({ name: 'serviceId', required: true })
  @ApiQuery({ name: 'providerName', required: false })
  async getKeysForService(
    @Query('serviceId') serviceId: string,
    @Query('providerName') providerName?: string,
  ) {
    return this.service.getKeysForService(serviceId, providerName);
  }
}
