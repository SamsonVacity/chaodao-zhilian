import {
  Controller,
  Get,
  Post,
  Put,
  Patch,
  Delete,
  Body,
  Param,
  Query,
  Req,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { ProductsService } from './products.service';
import { CreateProductDto } from './dto/create-product.dto';
import { UpdateProductDto } from './dto/update-product.dto';
import { QueryProductDto } from './dto/query-product.dto';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Public } from '../common/decorators/public.decorator';
import { AuditService } from '../audit/audit.service';
import { pick, diffObject } from '../audit/audit-rules';

/** 产品审计快照字段 */
const PRODUCT_SNAPSHOT_FIELDS = ['name', 'sku', 'status', 'price', 'categoryId', 'sortOrder'];

@ApiTags('产品')
@Controller('products')
export class ProductsController {
  constructor(private productsService: ProductsService, private audit: AuditService) {}

  @Post()
  @ApiBearerAuth()
  @ApiOperation({ summary: '创建产品' })
  async create(@Body() dto: CreateProductDto, @CurrentUser('id') userId: string, @Req() req: any) {
    const result = await this.productsService.create(dto, userId);
    await this.audit.log({
      action: 'create',
      resource: 'product',
      resourceId: String((result as any)?.id ?? ''),
      targetName: (result as any)?.name,
      after: pick(result, PRODUCT_SNAPSHOT_FIELDS),
    }).catch(() => {});
    return result;
  }

  @Get()
  @Public()
  @ApiOperation({ summary: '查询产品列表' })
  async findAll(@Query() query: QueryProductDto) {
    return this.productsService.findAll(query);
  }

  @Get(':id')
  @Public()
  @ApiOperation({ summary: '获取产品详情' })
  async findOne(@Param('id') id: string) {
    return this.productsService.findById(id);
  }

  @Put(':id')
  @ApiBearerAuth()
  @ApiOperation({ summary: '更新产品' })
  async update(@Param('id') id: string, @Body() dto: UpdateProductDto, @Req() req: any) {
    const before = await this.productsService.findById(id).catch(() => null);
    const result = await this.productsService.update(id, dto);
    const beforeSnap = pick(before, PRODUCT_SNAPSHOT_FIELDS);
    const afterSnap = pick(result, PRODUCT_SNAPSHOT_FIELDS);
    await this.audit.log({
      action: 'update',
      resource: 'product',
      resourceId: id,
      targetName: (before as any)?.name,
      before: beforeSnap,
      after: afterSnap,
      details: { changed: diffObject(beforeSnap, afterSnap) },
    }).catch(() => {});
    return result;
  }

  @Patch(':id/status')
  @ApiBearerAuth()
  @ApiOperation({ summary: '更新产品状态' })
  async updateStatus(
    @Param('id') id: string,
    @Body('status') status: string,
    @Req() req: any,
  ) {
    const before = await this.productsService.findById(id).catch(() => null);
    const result = await this.productsService.updateStatus(id, status);
    await this.audit.log({
      action: 'updateStatus',
      resource: 'product',
      resourceId: id,
      targetName: (before as any)?.name,
      before: { status: (before as any)?.status },
      after: { status },
    }).catch(() => {});
    return result;
  }

  @Delete(':id')
  @ApiBearerAuth()
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: '删除产品' })
  async remove(@Param('id') id: string, @Req() req: any) {
    const before = await this.productsService.findById(id).catch(() => null);
    await this.productsService.remove(id);
    await this.audit.log({
      action: 'delete',
      resource: 'product',
      resourceId: id,
      targetName: (before as any)?.name,
      severity: 'high',
      before: pick(before, PRODUCT_SNAPSHOT_FIELDS),
    }).catch(() => {});
  }
}
