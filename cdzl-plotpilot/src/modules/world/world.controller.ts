import { Controller, Get, Post, Param, Body, Query } from '@nestjs/common';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { WorldService } from './world.service';

@Controller('api/v1/plot/novels/:novelId/world')
export class WorldController {
  constructor(private readonly service: WorldService) {}

  @Get('settings')
  async getSettings(@CurrentUser('id') uid: string, @Param('novelId') novelId: string, @Query('category') category?: string) {
    const data = await this.service.getSettings(uid, novelId, category);
    return { code: 200, data };
  }

  @Post('settings')
  async upsertSetting(@CurrentUser('id') uid: string, @Param('novelId') novelId: string, @Body() body: any) {
    const data = await this.service.upsertSetting(uid, novelId, body);
    return { code: 200, data };
  }

  @Get('knowledge-graph')
  async getKnowledgeGraph(@CurrentUser('id') uid: string, @Param('novelId') novelId: string) {
    const data = await this.service.getKnowledgeGraph(uid, novelId);
    return { code: 200, data };
  }

  @Get('knowledge-graph/:entityId')
  async queryGraph(@CurrentUser('id') uid: string, @Param('novelId') novelId: string, @Param('entityId') entityId: string) {
    const data = await this.service.queryGraph(uid, novelId, entityId);
    return { code: 200, data };
  }

  @Post('knowledge-graph/relation')
  async addRelation(@CurrentUser('id') uid: string, @Param('novelId') novelId: string, @Body() body: any) {
    const data = await this.service.addRelation(uid, novelId, body);
    return { code: 200, data };
  }

  @Get('chronicles')
  async getChronicles(@CurrentUser('id') uid: string, @Param('novelId') novelId: string, @Query('chapter') chapter?: string) {
    const data = await this.service.getChronicles(uid, novelId, chapter ? parseInt(chapter, 10) : undefined);
    return { code: 200, data };
  }

  @Post('chronicles')
  async addChronicle(@CurrentUser('id') uid: string, @Param('novelId') novelId: string, @Body() body: any) {
    const data = await this.service.addChronicleEntry(uid, novelId, body);
    return { code: 200, data };
  }

  @Get('cast')
  async getCast(@CurrentUser('id') uid: string, @Param('novelId') novelId: string) {
    const data = await this.service.getCast(uid, novelId);
    return { code: 200, data };
  }

  @Post('cast')
  async upsertCast(@CurrentUser('id') uid: string, @Param('novelId') novelId: string, @Body() body: any) {
    const data = await this.service.upsertCastMember(uid, novelId, body);
    return { code: 200, data };
  }

  @Get('cast/stats')
  async getCastStats(@CurrentUser('id') uid: string, @Param('novelId') novelId: string) {
    const data = await this.service.getCastStats(uid, novelId);
    return { code: 200, data };
  }
}
