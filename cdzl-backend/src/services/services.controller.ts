/**
 * 公开服务发现控制器
 *
 * 接口列表：
 *   GET /services    — 获取所有微服务列表（公开）
 *   GET /services/:id — 获取单个微服务详情
 */
import { Controller, Get, Param } from '@nestjs/common';
import { ApiTags, ApiOperation } from '@nestjs/swagger';
import { ServicesService } from './services.service';
import { Service } from './services.entity';
import { Public } from '../common/decorators/public.decorator';

@ApiTags('微服务发现')
@Controller('services')
export class ServicesController {
  constructor(private readonly servicesService: ServicesService) {}

  @Get()
  @Public()
  @ApiOperation({ summary: '获取所有微服务列表' })
  async findAll(): Promise<Service[]> {
    return this.servicesService.findAll();
  }

  @Get(':id')
  @ApiOperation({ summary: '获取单个微服务详情' })
  async findOne(@Param('id') id: string): Promise<Service> {
    return this.servicesService.findOne(id);
  }
}
