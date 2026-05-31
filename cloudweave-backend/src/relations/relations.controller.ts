import {
  Controller, Get, Post, Delete, Body, Param, Req,
  HttpCode, HttpStatus,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth, ApiResponse } from '@nestjs/swagger';
import { RelationsService } from './relations.service';
import { CreateRelationDto } from './dto/create-relation.dto';

@ApiTags('人物关系')
@Controller('projects/:projectId/relations')
@ApiBearerAuth()
export class RelationsController {
  constructor(private readonly service: RelationsService) {}

  @Get()
  @ApiOperation({ summary: '获取项目人物关系列表' })
  @ApiResponse({ status: 200, description: '关系列表' })
  findAll(@Param('projectId') projectId: string, @Req() req: any) {
    return this.service.findAll(projectId, req.user.sub);
  }

  @Post()
  @ApiOperation({ summary: '创建人物关系' })
  @ApiResponse({ status: 201, description: '创建成功' })
  create(@Param('projectId') projectId: string, @Req() req: any, @Body() dto: CreateRelationDto) {
    return this.service.create(projectId, req.user.sub, dto);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: '删除人物关系' })
  @ApiResponse({ status: 204, description: '删除成功' })
  @ApiResponse({ status: 404, description: '关系不存在' })
  async delete(@Param('projectId') projectId: string, @Param('id') id: string, @Req() req: any) {
    await this.service.delete(projectId, id, req.user.sub);
  }
}
