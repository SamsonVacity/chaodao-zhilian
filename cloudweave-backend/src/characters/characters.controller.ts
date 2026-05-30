import {
  Controller, Get, Post, Put, Delete, Body, Param, UseGuards, Req,
  HttpCode, HttpStatus,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth, ApiResponse } from '@nestjs/swagger';
import { CharactersService } from './characters.service';
import { CreateCharacterDto } from './dto/create-character.dto';
import { UpdateCharacterDto } from './dto/update-character.dto';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';

@ApiTags('人物管理')
@Controller('projects/:projectId/characters')
@UseGuards(JwtAuthGuard)
@ApiBearerAuth()
export class CharactersController {
  constructor(private readonly service: CharactersService) {}

  @Get()
  @ApiOperation({ summary: '获取项目人物列表' })
  @ApiResponse({ status: 200, description: '人物列表' })
  findAll(@Param('projectId') projectId: string, @Req() req: any) {
    return this.service.findAll(projectId, req.user.sub);
  }

  @Get(':id')
  @ApiOperation({ summary: '获取人物详情' })
  @ApiResponse({ status: 200, description: '人物详情' })
  @ApiResponse({ status: 404, description: '人物不存在' })
  findOne(@Param('projectId') projectId: string, @Param('id') id: string, @Req() req: any) {
    return this.service.findOne(projectId, id, req.user.sub);
  }

  @Post()
  @ApiOperation({ summary: '创建人物' })
  @ApiResponse({ status: 201, description: '创建成功' })
  create(@Param('projectId') projectId: string, @Req() req: any, @Body() dto: CreateCharacterDto) {
    return this.service.create(projectId, req.user.sub, dto);
  }

  @Put(':id')
  @ApiOperation({ summary: '编辑人物' })
  @ApiResponse({ status: 200, description: '更新成功' })
  @ApiResponse({ status: 404, description: '人物不存在' })
  update(
    @Param('projectId') projectId: string,
    @Param('id') id: string,
    @Req() req: any,
    @Body() dto: UpdateCharacterDto,
  ) {
    return this.service.update(projectId, id, req.user.sub, dto);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: '删除人物' })
  @ApiResponse({ status: 204, description: '删除成功' })
  @ApiResponse({ status: 404, description: '人物不存在' })
  async delete(@Param('projectId') projectId: string, @Param('id') id: string, @Req() req: any) {
    await this.service.delete(projectId, id, req.user.sub);
  }
}
