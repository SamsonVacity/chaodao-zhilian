import { Controller, Get, Post, Patch, Delete, Param, Body, UseGuards } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { ServicesService } from './services.service';
import { Service } from './services.entity';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { Public } from '../common/decorators/public.decorator';

@ApiTags('微服务管理')
@Controller('services')
@UseGuards(JwtAuthGuard)
@ApiBearerAuth()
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

  @Post()
  @ApiOperation({ summary: '注册微服务' })
  async register(@Body() dto: { name: string; displayName?: string; url: string; status?: string; healthCheckUrl?: string }): Promise<Service> {
    return this.servicesService.upsert(dto);
  }

  @Patch(':id/status')
  @ApiOperation({ summary: '更新微服务状态' })
  async updateStatus(@Param('id') id: string, @Body('status') status: string): Promise<Service> {
    return this.servicesService.updateStatus(id, status);
  }

  @Delete(':id')
  @ApiOperation({ summary: '删除微服务' })
  async remove(@Param('id') id: string): Promise<{ message: string }> {
    await this.servicesService.remove(id);
    return { message: '服务已删除' };
  }
}
