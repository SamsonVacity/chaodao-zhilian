import { Controller, Get, Post, Put, Delete, Param, Body, Query, UseGuards } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiQuery, ApiBearerAuth } from '@nestjs/swagger';
import { RatesService } from './rates.service';
import { CreateRateDto, UpdateRateDto } from './dto/rate.dto';
import { JwtAuthGuard, Roles } from '../common/guards/jwt-auth.guard';

@ApiTags('费率管理')
@Controller('api/v1/models/rates')
@UseGuards(JwtAuthGuard)
@ApiBearerAuth()
@Roles('admin', 'maintainer')
export class RatesController {
  constructor(private readonly ratesService: RatesService) {}

  @Get()
  @ApiOperation({ summary: '费率列表' })
  @ApiQuery({ name: 'page', required: false })
  @ApiQuery({ name: 'pageSize', required: false })
  @ApiQuery({ name: 'model', required: false, description: '模型名搜索' })
  findAll(
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string,
    @Query('model') model?: string,
  ) {
    return this.ratesService.findAll({
      page: page ? parseInt(page) : 1,
      pageSize: pageSize ? parseInt(pageSize) : 50,
      model,
    });
  }

  @Get(':id')
  @ApiOperation({ summary: '费率详情' })
  findOne(@Param('id') id: number) {
    return this.ratesService.findOne(id);
  }

  @Get('lookup/:model')
  @ApiOperation({ summary: '查询模型费率' })
  lookupRate(
    @Param('model') model: string,
    @Query('channelId') channelId?: string,
    @Query('group') group?: string,
  ) {
    return this.ratesService.findRate(
      model,
      channelId ? parseInt(channelId) : undefined,
      group,
    );
  }

  @Post()
  @ApiOperation({ summary: '创建费率' })
  create(@Body() dto: CreateRateDto) {
    return this.ratesService.create(dto);
  }

  @Put(':id')
  @ApiOperation({ summary: '更新费率' })
  update(@Param('id') id: number, @Body() dto: UpdateRateDto) {
    return this.ratesService.update(id, dto);
  }

  @Delete(':id')
  @ApiOperation({ summary: '删除费率' })
  remove(@Param('id') id: number) {
    return this.ratesService.remove(id);
  }
}
