import { Controller, Get, Post, Delete, Param, Body, UseGuards, Req } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { ApiKeysService } from './api-keys.service';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';

@ApiTags('API 密钥管理')
@Controller('api-keys')
@UseGuards(JwtAuthGuard)
@ApiBearerAuth()
export class ApiKeysController {
  constructor(private readonly apiKeysService: ApiKeysService) {}

  @Get()
  @ApiOperation({ summary: '获取所有 API 密钥' })
  async findAll() {
    return this.apiKeysService.findAll();
  }

  @Get('mine')
  @ApiOperation({ summary: '获取当前用户的 API 密钥' })
  async findMine(@Req() req: any) {
    return this.apiKeysService.findAll(req.user.id);
  }

  @Post()
  @ApiOperation({ summary: '创建新的 API 密钥' })
  async create(@Req() req: any, @Body() dto: { keyName: string; scopes?: string; rateLimit?: number }) {
    const result = await this.apiKeysService.create(req.user.id, dto);
    return {
      id: result.id,
      keyName: result.keyName,
      keyPrefix: result.keyPrefix,
      apiKey: (result as any).rawKey,
      scopes: result.scopes,
      rateLimit: result.rateLimit,
      message: '请保存此密钥，关闭后将无法再次查看完整密钥',
    };
  }

  @Post(':id/revoke')
  @ApiOperation({ summary: '撤销 API 密钥' })
  async revoke(@Param('id') id: string) {
    return this.apiKeysService.revoke(id);
  }

  @Post(':id/regenerate')
  @ApiOperation({ summary: '重新生成 API 密钥' })
  async regenerate(@Param('id') id: string) {
    const result = await this.apiKeysService.regenerate(id);
    return {
      id: result.id,
      keyName: result.keyName,
      keyPrefix: result.keyPrefix,
      apiKey: (result as any).rawKey,
    };
  }

  @Delete(':id')
  @ApiOperation({ summary: '删除 API 密钥' })
  async delete(@Param('id') id: string) {
    await this.apiKeysService.delete(id);
    return { message: '已删除' };
  }
}
