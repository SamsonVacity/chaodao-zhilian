import {
  Controller, Get, Post, Put, Delete, Body, Param, UseGuards, Req,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { ProjectsService } from './projects.service';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';

@ApiTags('小说项目')
@Controller('projects')
@UseGuards(JwtAuthGuard)
@ApiBearerAuth()
export class ProjectsController {
  constructor(private readonly service: ProjectsService) {}

  @Get()
  @ApiOperation({ summary: '获取当前用户的项目列表' })
  findAll(@Req() req: any) {
    return this.service.findAll(req.user.sub);
  }

  @Get(':id')
  @ApiOperation({ summary: '获取项目详情' })
  findOne(@Param('id') id: string, @Req() req: any) {
    return this.service.findOne(id, req.user.sub);
  }

  @Post()
  @ApiOperation({ summary: '创建小说项目' })
  create(@Req() req: any, @Body() body: any) {
    return this.service.create(req.user.sub, body);
  }

  @Put(':id')
  @ApiOperation({ summary: '更新项目' })
  update(@Param('id') id: string, @Req() req: any, @Body() body: any) {
    return this.service.update(id, req.user.sub, body);
  }

  @Delete(':id')
  @ApiOperation({ summary: '删除项目' })
  delete(@Param('id') id: string, @Req() req: any) {
    return this.service.delete(id, req.user.sub);
  }
}
