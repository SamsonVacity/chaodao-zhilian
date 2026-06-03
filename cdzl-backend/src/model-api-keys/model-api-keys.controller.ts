import { Controller, Get, Post, Put, Delete, Param, Body, Query, UseGuards } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth, ApiQuery } from '@nestjs/swagger';
import { ModelApiKeysService } from './model-api-keys.service';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { ModelApiKey } from './model-api-key.entity';

@ApiTags('模型 API Key 管理')
@Controller('model-api-keys')
export class ModelApiKeysController {
  constructor(private readonly service: ModelApiKeysService) {}

  /**
   * 子服务查询可用 Key（无需 JWT 认证，按 providerName 过滤）
   * 任何服务都可以调用此接口获取可用的模型 Key
   */
  @Get('available')
  @ApiOperation({ summary: '【开放】查询可用模型 Key（供子服务调用）' })
  @ApiQuery({ name: 'providerName', required: false })
  async getAvailableKeys(@Query('providerName') providerName?: string) {
    return this.service.getAvailableKeys(providerName);
  }

  @Get()
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: '获取所有模型 API Key（管理员）' })
  @ApiQuery({ name: 'providerName', required: false })
  @ApiQuery({ name: 'isActive', required: false })
  async findAll(
    @Query('providerName') providerName?: string,
    @Query('isActive') isActive?: string,
  ) {
    return this.service.findAll({
      providerName,
      isActive: isActive !== undefined ? isActive === 'true' : undefined,
    });
  }

  @Get(':id')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: '获取单个模型 API Key' })
  async findOne(@Param('id') id: string) {
    return this.service.findById(id);
  }

  @Post()
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: '创建模型 API Key' })
  async create(@Body() dto: Partial<ModelApiKey>) {
    return this.service.create(dto);
  }

  @Put(':id')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: '更新模型 API Key' })
  async update(@Param('id') id: string, @Body() dto: Partial<ModelApiKey>) {
    return this.service.update(id, dto);
  }

  @Delete(':id')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: '删除模型 API Key' })
  async delete(@Param('id') id: string) {
    return this.service.delete(id);
  }

  @Post(':id/toggle')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: '启用/禁用模型 API Key' })
  async toggle(@Param('id') id: string, @Body('isActive') isActive: boolean) {
    return this.service.toggleActive(id, isActive);
  }

  @Post(':id/verify')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: '验证单个 Key 连通性' })
  async verifyKey(@Param('id') id: string) {
    return this.service.verifyKey(id);
  }

  @Post('verify-all')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: '批量验证所有活跃 Key 连通性' })
  async verifyAllKeys() {
    return this.service.verifyAllKeys();
  }
}
