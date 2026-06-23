import { Controller, Get, Post, Patch, Delete, Param, Body } from '@nestjs/common';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { PlanningService, ForeshadowReveal, ForeshadowHealth, ForeshadowStats } from './planning.service';
import { CreateStoryNodeDto, UpdateStoryNodeDto } from './dto/create-story-node.dto';
import { CreateStorylineDto, UpdateStorylineDto } from './dto/create-storyline.dto';
import { CreatePlotArcDto, UpdatePlotArcDto } from './dto/create-plot-arc.dto';
import { CreatePlotPointDto, UpdatePlotPointDto } from './dto/create-plot-point.dto';
import { CreateForeshadowDto, UpdateForeshadowDto } from './dto/create-foreshadow.dto';

/** 伏笔检测所需的章节引用 */
interface ChapterSnapshot {
  id: string;
  novelId: string;
  userId: string;
  number: number;
  title: string;
  content: string;
  tensionScore: number;
}

@Controller('planning')
export class PlanningController {
  constructor(private readonly service: PlanningService) {}

  // ======================== Story Nodes ========================
  @Get('story-nodes/novel/:novelId') findAllStoryNodes(@Param('novelId') id: string, @CurrentUser('id') uid: string) { return this.service.findAllStoryNodes(id, uid); }
  @Get('story-nodes/:id') findOneStoryNode(@Param('id') id: string, @CurrentUser('id') uid: string) { return this.service.findOneStoryNode(id, uid); }
  @Post('story-nodes') createStoryNode(@CurrentUser('id') uid: string, @Body() dto: CreateStoryNodeDto) { return this.service.createStoryNode(uid, dto); }
  @Patch('story-nodes/:id') updateStoryNode(@Param('id') id: string, @CurrentUser('id') uid: string, @Body() dto: UpdateStoryNodeDto) { return this.service.updateStoryNode(id, uid, dto); }
  @Delete('story-nodes/:id') removeStoryNode(@Param('id') id: string, @CurrentUser('id') uid: string) { return this.service.removeStoryNode(id, uid); }

  // ======================== Storylines ========================
  @Get('storylines/novel/:novelId') findAllStorylines(@Param('novelId') id: string, @CurrentUser('id') uid: string) { return this.service.findAllStorylines(id, uid); }
  @Get('storylines/:id') findOneStoryline(@Param('id') id: string, @CurrentUser('id') uid: string) { return this.service.findOneStoryline(id, uid); }
  @Post('storylines') createStoryline(@CurrentUser('id') uid: string, @Body() dto: CreateStorylineDto) { return this.service.createStoryline(uid, dto); }
  @Patch('storylines/:id') updateStoryline(@Param('id') id: string, @CurrentUser('id') uid: string, @Body() dto: UpdateStorylineDto) { return this.service.updateStoryline(id, uid, dto); }
  @Delete('storylines/:id') removeStoryline(@Param('id') id: string, @CurrentUser('id') uid: string) { return this.service.removeStoryline(id, uid); }

  // ======================== Plot Arcs ========================
  @Get('plot-arcs/novel/:novelId') findAllPlotArcs(@Param('novelId') id: string, @CurrentUser('id') uid: string) { return this.service.findAllPlotArcs(id, uid); }
  @Get('plot-arcs/:id') findOnePlotArc(@Param('id') id: string, @CurrentUser('id') uid: string) { return this.service.findOnePlotArc(id, uid); }
  @Post('plot-arcs') createPlotArc(@CurrentUser('id') uid: string, @Body() dto: CreatePlotArcDto) { return this.service.createPlotArc(uid, dto); }
  @Patch('plot-arcs/:id') updatePlotArc(@Param('id') id: string, @CurrentUser('id') uid: string, @Body() dto: UpdatePlotArcDto) { return this.service.updatePlotArc(id, uid, dto); }
  @Delete('plot-arcs/:id') removePlotArc(@Param('id') id: string, @CurrentUser('id') uid: string) { return this.service.removePlotArc(id, uid); }

  // ======================== Plot Points ========================
  @Get('plot-points/novel/:novelId') findAllPlotPoints(@Param('novelId') id: string, @CurrentUser('id') uid: string) { return this.service.findAllPlotPoints(id, uid); }
  @Get('plot-points/:id') findOnePlotPoint(@Param('id') id: string, @CurrentUser('id') uid: string) { return this.service.findOnePlotPoint(id, uid); }
  @Post('plot-points') createPlotPoint(@CurrentUser('id') uid: string, @Body() dto: CreatePlotPointDto) { return this.service.createPlotPoint(uid, dto); }
  @Patch('plot-points/:id') updatePlotPoint(@Param('id') id: string, @CurrentUser('id') uid: string, @Body() dto: UpdatePlotPointDto) { return this.service.updatePlotPoint(id, uid, dto); }
  @Delete('plot-points/:id') removePlotPoint(@Param('id') id: string, @CurrentUser('id') uid: string) { return this.service.removePlotPoint(id, uid); }

  // ======================== Foreshadows ========================
  @Get('foreshadows/novel/:novelId') findAllForeshadows(@Param('novelId') id: string, @CurrentUser('id') uid: string) { return this.service.findAllForeshadows(id, uid); }
  @Get('foreshadows/:id') findOneForeshadow(@Param('id') id: string, @CurrentUser('id') uid: string) { return this.service.findOneForeshadow(id, uid); }
  @Post('foreshadows') createForeshadow(@CurrentUser('id') uid: string, @Body() dto: CreateForeshadowDto) { return this.service.createForeshadow(uid, dto); }
  @Patch('foreshadows/:id') updateForeshadow(@Param('id') id: string, @CurrentUser('id') uid: string, @Body() dto: UpdateForeshadowDto) { return this.service.updateForeshadow(id, uid, dto); }
  @Delete('foreshadows/:id') removeForeshadow(@Param('id') id: string, @CurrentUser('id') uid: string) { return this.service.removeForeshadow(id, uid); }

  // ======================== 伏笔注册表 ========================
  @Get('foreshadows/active/:novelId')
  async getActiveForeshadows(@Param('novelId') novelId: string, @CurrentUser('id') uid: string) {
    return this.service.getActiveForeshadows(novelId, uid);
  }

  @Post('foreshadows/detect-reveals/:novelId/:chapterId')
  async detectForeshadowReveals(
    @Param('novelId') novelId: string,
    @Param('chapterId') chapterId: string,
    @CurrentUser('id') uid: string,
  ): Promise<ForeshadowReveal[]> {
    const chapter: ChapterSnapshot = { id: chapterId, novelId, userId: uid, number: 0, title: '', content: '', tensionScore: 50 };
    return this.service.detectForeshadowReveals(chapter as any, novelId, uid);
  }

  @Post('foreshadows/:id/auto-close')
  async autoCloseForeshadow(
    @Param('id') id: string,
    @CurrentUser('id') uid: string,
    @Body() body: { revealChapterId: string; revealChapterTitle: string },
  ) {
    return this.service.autoCloseForeshadow(id, body.revealChapterId, body.revealChapterTitle, uid);
  }

  @Post('foreshadows/detect-new/:novelId/:chapterId')
  async detectNewForeshadows(
    @Param('novelId') novelId: string,
    @Param('chapterId') chapterId: string,
    @CurrentUser('id') uid: string,
  ) {
    const chapter: ChapterSnapshot = { id: chapterId, novelId, userId: uid, number: 0, title: '', content: '', tensionScore: 50 };
    return this.service.detectNewForeshadows(chapter as any, novelId, uid);
  }

  @Get('foreshadows/health/:novelId')
  async foreshadowHealthCheck(@Param('novelId') novelId: string, @CurrentUser('id') uid: string): Promise<ForeshadowHealth> {
    return this.service.foreshadowHealthCheck(novelId, uid);
  }

  @Get('foreshadows/stats/:novelId')
  async getForeshadowStats(@Param('novelId') novelId: string, @CurrentUser('id') uid: string): Promise<ForeshadowStats> {
    return this.service.getForeshadowStats(novelId, uid);
  }

  // ======================== 持续规划引擎 (P0 补强) ========================

  @Post('plan-next-chapter/:novelId')
  async planNextChapter(@Param('novelId') novelId: string, @CurrentUser('id') uid: string) {
    return this.service.planNextChapter(novelId, uid);
  }

  @Post('reconcile/:novelId/:chapterId')
  async reconcilePlan(
    @Param('novelId') novelId: string,
    @Param('chapterId') chapterId: string,
    @Body() body: { chapterContent: string; planJson: string },
    @CurrentUser('id') uid: string,
  ) {
    return this.service.reconcilePlanVsExecution(novelId, chapterId, body.chapterContent, body.planJson, uid);
  }

  @Post('weave-storylines/:novelId')
  async weaveStorylines(
    @Param('novelId') novelId: string,
    @Body() body: { targetChapterNumber: number },
    @CurrentUser('id') uid: string,
  ) {
    return this.service.weaveStorylines(novelId, body.targetChapterNumber, uid);
  }

  @Get('arc-progress/:novelId')
  async arcProgressTracking(@Param('novelId') novelId: string, @CurrentUser('id') uid: string) {
    return this.service.arcProgressTracking(novelId, uid);
  }

  @Get('foreshadow-schedule/:novelId')
  async foreshadowPayoffScheduling(@Param('novelId') novelId: string, @CurrentUser('id') uid: string) {
    return this.service.foreshadowPayoffScheduling(novelId, uid);
  }
}
