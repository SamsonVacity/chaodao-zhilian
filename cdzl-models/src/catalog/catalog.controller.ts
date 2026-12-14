import { Controller, Get, Post, Body } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { CatalogService } from './catalog.service';
import { CatalogSource } from './catalog.types';

@ApiTags('模型目录')
@ApiBearerAuth()
@Controller('api/v1/models/catalog')
export class CatalogController {
  constructor(private readonly catalogService: CatalogService) {}

  @Get('sources')
  @ApiOperation({ summary: '可用的公共模型目录来源' })
  sources() {
    return this.catalogService.sources();
  }

  @Post('preview')
  @ApiOperation({ summary: '预览某个目录的模型清单（标注是否已登记）' })
  preview(
    @Body()
    body: { source: CatalogSource; query?: string; vendor?: string; type?: string },
  ) {
    return this.catalogService.preview(body || ({} as any));
  }

  @Post('import')
  @ApiOperation({ summary: '把选中的模型导入模型列表（不覆盖 manual 记录）' })
  importModels(@Body() body: { source: CatalogSource; names: string[] }) {
    return this.catalogService.importModels(body?.source, body?.names || []);
  }

  @Post('sync')
  @ApiOperation({ summary: '立即同步全部目录来源' })
  sync() {
    return this.catalogService.syncAll();
  }
}
