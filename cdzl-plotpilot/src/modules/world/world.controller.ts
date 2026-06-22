import { Controller, Get, Post, Param, Body, Query, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { WorldService } from './world.service';

@Controller('api/v1/plot/novels/:novelId/world')
@UseGuards(JwtAuthGuard)
export class WorldController {
  constructor(private readonly service: WorldService) {}

  @Get('settings')
  async getSettings(@Param('novelId') novelId: string, @Query('category') category?: string) {
    const data = await this.service.getSettings(novelId, category);
    return { code: 200, data };
  }

  @Post('settings')
  async upsertSetting(@Param('novelId') novelId: string, @Body() body: any) {
    const data = await this.service.upsertSetting(novelId, body);
    return { code: 200, data };
  }

  @Get('knowledge-graph')
  async getKnowledgeGraph(@Param('novelId') novelId: string) {
    const data = await this.service.getKnowledgeGraph(novelId);
    return { code: 200, data };
  }

  @Get('knowledge-graph/:entityId')
  async queryGraph(@Param('novelId') novelId: string, @Param('entityId') entityId: string) {
    const data = await this.service.queryGraph(novelId, entityId);
    return { code: 200, data };
  }

  @Post('knowledge-graph/relation')
  async addRelation(@Param('novelId') novelId: string, @Body() body: any) {
    const data = await this.service.addRelation(novelId, body);
    return { code: 200, data };
  }

  @Get('chronicles')
  async getChronicles(@Param('novelId') novelId: string, @Query('chapter') chapter?: string) {
    const data = await this.service.getChronicles(novelId, chapter ? parseInt(chapter, 10) : undefined);
    return { code: 200, data };
  }

  @Post('chronicles')
  async addChronicle(@Param('novelId') novelId: string, @Body() body: any) {
    const data = await this.service.addChronicleEntry(novelId, body);
    return { code: 200, data };
  }

  @Get('cast')
  async getCast(@Param('novelId') novelId: string) {
    const data = await this.service.getCast(novelId);
    return { code: 200, data };
  }

  @Post('cast')
  async upsertCast(@Param('novelId') novelId: string, @Body() body: any) {
    const data = await this.service.upsertCastMember(novelId, body);
    return { code: 200, data };
  }

  @Get('cast/stats')
  async getCastStats(@Param('novelId') novelId: string) {
    const data = await this.service.getCastStats(novelId);
    return { code: 200, data };
  }
}
