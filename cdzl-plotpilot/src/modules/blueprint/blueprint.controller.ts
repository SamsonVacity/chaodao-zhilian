import { Controller, Get, Post, Patch, Param, Body } from '@nestjs/common';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { BlueprintService } from './blueprint.service';

@Controller('api/v1/plot/novels/:novelId/blueprint')
export class BlueprintController {
  constructor(private readonly service: BlueprintService) {}

  @Get('structure')
  async getStructure(@CurrentUser('id') uid: string, @Param('novelId') novelId: string) {
    const data = await this.service.getStructure(uid, novelId);
    return { code: 200, data };
  }

  @Post('structure')
  async upsertStructure(@CurrentUser('id') uid: string, @Param('novelId') novelId: string, @Body() body: any) {
    const data = await this.service.upsertStructure(uid, novelId, body);
    return { code: 200, data };
  }

  @Post('plan-act')
  async planAct(@CurrentUser('id') uid: string, @Param('novelId') novelId: string, @Body() body: any) {
    const data = await this.service.planAct(uid, novelId, body);
    return { code: 200, data };
  }

  @Post('plan-chapter')
  async planChapter(@CurrentUser('id') uid: string, @Param('novelId') novelId: string, @Body() body: any) {
    const data = await this.service.planChapter(uid, novelId, body);
    return { code: 200, data };
  }

  @Get('chapter/:chapterNumber')
  async getBlueprint(@CurrentUser('id') uid: string, @Param('novelId') novelId: string, @Param('chapterNumber') cn: string) {
    const data = await this.service.getChapterBlueprint(uid, novelId, parseInt(cn, 10));
    return { code: 200, data };
  }

  @Post('evaluate')
  async evaluate(@CurrentUser('id') uid: string, @Param('novelId') novelId: string, @Body() body: any) {
    const data = await this.service.evaluatePlan(uid, novelId, body);
    return { code: 200, data };
  }

  @Post('adjust')
  async adjust(@CurrentUser('id') uid: string, @Param('novelId') novelId: string, @Body() body: any) {
    const data = await this.service.adjustPlan(uid, novelId, body);
    return { code: 200, data };
  }

  // ======================== P0 补强 API ========================

  @Post('generate-full')
  async generateFullBlueprint(
    @CurrentUser('id') uid: string,
    @Param('novelId') novelId: string,
    @Body() body: { novelTitle: string; novelDescription: string; totalChapters?: number },
  ) {
    const data = await this.service.generateFullBlueprint(
      uid, novelId, body.novelTitle, body.novelDescription, body.totalChapters || 30,
    );
    return { code: 200, data };
  }

  @Get('progress')
  async trackProgress(@CurrentUser('id') uid: string, @Param('novelId') novelId: string) {
    const data = await this.service.trackBlueprintProgress(uid, novelId);
    return { code: 200, data };
  }

  @Get('acts')
  async getActPlans(@CurrentUser('id') uid: string, @Param('novelId') novelId: string) {
    const data = await this.service.getActPlans(uid, novelId);
    return { code: 200, data };
  }

  @Patch('chapter/:chapterNumber/status')
  async updateStatus(
    @CurrentUser('id') uid: string,
    @Param('novelId') novelId: string,
    @Param('chapterNumber') cn: string,
    @Body() body: { status: string },
  ) {
    const data = await this.service.updateBlueprintStatus(uid, novelId, parseInt(cn, 10), body.status);
    return { code: 200, data };
  }
}
