import {
  Controller, Get, Post, Put, Delete, Body, Param, UseGuards, Req,
  HttpCode, HttpStatus,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth, ApiResponse } from '@nestjs/swagger';
import { WorldbuildingService } from './worldbuilding.service';
import { CreateWorldSettingDto } from './dto/create-world-setting.dto';
import { UpdateWorldSettingDto } from './dto/update-world-setting.dto';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';

@ApiTags('世界观设定')
@Controller('projects/:projectId/world')
@UseGuards(JwtAuthGuard)
@ApiBearerAuth()
export class WorldbuildingController {
  constructor(private readonly service: WorldbuildingService) {}

  @Get()
  @ApiOperation({ summary: '获取项目世界观设定列表' })
  @ApiResponse({ status: 200, description: '世界观设定列表' })
  findAll(@Param('projectId') projectId: string, @Req() req: any) {
    return this.service.findAll(projectId, req.user.sub);
  }

  @Get(':id')
  @ApiOperation({ summary: '获取世界观设定详情' })
  @ApiResponse({ status: 200, description: '设定详情' })
  @ApiResponse({ status: 404, description: '设定不存在' })
  findOne(@Param('projectId') projectId: string, @Param('id') id: string, @Req() req: any) {
    return this.service.findOne(projectId, id, req.user.sub);
  }

  @Post()
  @ApiOperation({ summary: '添加世界观设定' })
  @ApiResponse({ status: 201, description: '创建成功' })
  create(@Param('projectId') projectId: string, @Req() req: any, @Body() dto: CreateWorldSettingDto) {
    return this.service.create(projectId, req.user.sub, dto);
  }

  @Put(':id')
  @ApiOperation({ summary: '编辑世界观设定' })
  @ApiResponse({ status: 200, description: '更新成功' })
  @ApiResponse({ status: 404, description: '设定不存在' })
  update(
    @Param('projectId') projectId: string,
    @Param('id') id: string,
    @Req() req: any,
    @Body() dto: UpdateWorldSettingDto,
  ) {
    return this.service.update(projectId, id, req.user.sub, dto);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: '删除世界观设定' })
  @ApiResponse({ status: 204, description: '删除成功' })
  @ApiResponse({ status: 404, description: '设定不存在' })
  async delete(@Param('projectId') projectId: string, @Param('id') id: string, @Req() req: any) {
    await this.service.delete(projectId, id, req.user.sub);
  }
}
