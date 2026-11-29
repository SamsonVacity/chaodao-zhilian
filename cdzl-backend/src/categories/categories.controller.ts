import {
  Controller,
  Get,
  Post,
  Put,
  Delete,
  Body,
  Param,
  Req,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { CategoriesService } from './categories.service';
import { CreateCategoryDto } from './dto/create-category.dto';
import { UpdateCategoryDto } from './dto/update-category.dto';
import { Public } from '../common/decorators/public.decorator';
import { AuditService } from '../audit/audit.service';

@ApiTags('分类')
@Controller('categories')
export class CategoriesController {
  constructor(private categoriesService: CategoriesService, private audit: AuditService) {}

  @Post()
  @ApiBearerAuth()
  @ApiOperation({ summary: '创建分类' })
  async create(@Body() dto: CreateCategoryDto, @Req() req: any) {
    const result = await this.categoriesService.create(dto);
    await this.audit.log({
      action: 'create',
      resource: 'category',
      resourceId: String((result as any)?.id ?? ''),
      targetName: (result as any)?.name,
      after: { name: (result as any)?.name, parentId: (result as any)?.parentId },
    }).catch(() => {});
    return result;
  }

  @Get()
  @Public()
  @ApiOperation({ summary: '获取所有分类（树形结构）' })
  async findAll() {
    return this.categoriesService.findAll();
  }

  @Get(':id')
  @Public()
  @ApiOperation({ summary: '获取分类详情' })
  async findOne(@Param('id') id: string) {
    return this.categoriesService.findById(id);
  }

  @Put(':id')
  @ApiBearerAuth()
  @ApiOperation({ summary: '更新分类' })
  async update(@Param('id') id: string, @Body() dto: UpdateCategoryDto, @Req() req: any) {
    const before = await this.categoriesService.findById(id).catch(() => null);
    const result = await this.categoriesService.update(id, dto);
    await this.audit.log({
      action: 'update',
      resource: 'category',
      resourceId: id,
      targetName: (before as any)?.name,
      before: (before as any)?.name ? { name: (before as any).name } : null,
      after: (result as any)?.name ? { name: (result as any).name } : null,
      details: { submitted: Object.keys(dto || {}) },
    }).catch(() => {});
    return result;
  }

  @Delete(':id')
  @ApiBearerAuth()
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: '删除分类' })
  async remove(@Param('id') id: string, @Req() req: any) {
    const before = await this.categoriesService.findById(id).catch(() => null);
    await this.categoriesService.remove(id);
    await this.audit.log({
      action: 'delete',
      resource: 'category',
      resourceId: id,
      targetName: (before as any)?.name,
      severity: 'high',
      before: (before as any)?.name ? { name: (before as any).name } : null,
    }).catch(() => {});
  }
}
