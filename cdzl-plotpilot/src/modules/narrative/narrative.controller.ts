import { Controller, Get, Post, Put, Delete, Param, Body, Query } from '@nestjs/common';
import { NarrativeService } from './narrative.service';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import {
  CreateNarrativeAnalysisDto,
  CreateBeatDto,
  UpdateBeatDto,
  GenerateBeatsDto,
  ReorderBeatsDto,
} from './dto/narrative.dto';

@Controller('api/v1/plot/novels')
export class NarrativeController {
  constructor(private readonly narrativeService: NarrativeService) {}

  // ======================== Narrative Analysis (Existing) ========================

  @Post('narrative/analyze')
  analyze(@CurrentUser('id') uid: string, @Body() dto: CreateNarrativeAnalysisDto) {
    return this.narrativeService.analyze(uid, dto);
  }

  @Get('narrative/analyses')
  findAnalyses(
    @CurrentUser('id') uid: string,
    @Query('novelId') novelId?: string,
    @Query('chapterId') chapterId?: string,
  ) {
    return this.narrativeService.findAnalyses(uid, novelId, chapterId);
  }

  @Get('narrative/analyses/:id')
  findOneAnalysis(@CurrentUser('id') uid: string, @Param('id') id: string) {
    return this.narrativeService.findOneAnalysis(uid, id);
  }

  // ======================== Narrative Beats (Existing) ========================

  @Post('narrative/beats')
  createBeat(@CurrentUser('id') uid: string, @Body() dto: CreateBeatDto) {
    return this.narrativeService.createBeat(uid, dto);
  }

  @Get('narrative/beats')
  findBeats(
    @CurrentUser('id') uid: string,
    @Query('novelId') novelId?: string,
    @Query('chapterId') chapterId?: string,
  ) {
    return this.narrativeService.findBeats(uid, novelId, chapterId);
  }

  @Put('narrative/beats/:id')
  updateBeat(@CurrentUser('id') uid: string, @Param('id') id: string, @Body() dto: UpdateBeatDto) {
    return this.narrativeService.updateBeat(uid, id, dto);
  }

  @Delete('narrative/beats/:id')
  deleteBeat(@CurrentUser('id') uid: string, @Param('id') id: string) {
    return this.narrativeService.deleteBeat(uid, id);
  }

  @Post('narrative/beats/generate')
  generateBeats(@CurrentUser('id') uid: string, @Body() dto: GenerateBeatsDto) {
    return this.narrativeService.generateBeats(uid, dto);
  }

  @Post('narrative/beats/reorder')
  reorderBeats(@CurrentUser('id') uid: string, @Body() dto: ReorderBeatsDto) {
    return this.narrativeService.reorderBeats(uid, dto);
  }

  @Get('narrative/tension/:novelId')
  getTensionCurve(@CurrentUser('id') uid: string, @Param('novelId') novelId: string) {
    return this.narrativeService.getTensionCurve(uid, novelId);
  }

  // ======================== NI: Narrative Facts ========================

  @Post(':novelId/narrative/facts/extract')
  extractFacts(
    @CurrentUser('id') uid: string,
    @Param('novelId') novelId: string,
    @Body() body: { chapterNumber: number; content: string },
  ) {
    return this.narrativeService.extractFacts(uid, novelId, body.chapterNumber, body.content);
  }

  @Get(':novelId/narrative/facts')
  getFacts(
    @CurrentUser('id') uid: string,
    @Param('novelId') novelId: string,
    @Query('chapter') chapter?: string,
  ) {
    return this.narrativeService.getFacts(uid, novelId, chapter ? parseInt(chapter) : undefined);
  }

  @Get(':novelId/narrative/facts/stats')
  getFactStats(@CurrentUser('id') uid: string, @Param('novelId') novelId: string) {
    return this.narrativeService.getFactStats(uid, novelId);
  }

  // ======================== NI: Narrative Debts ========================

  @Get(':novelId/narrative/debts')
  getDebts(@CurrentUser('id') uid: string, @Param('novelId') novelId: string) {
    return this.narrativeService.getDebts(uid, novelId);
  }

  @Get(':novelId/narrative/debts/open')
  getOpenDebts(@CurrentUser('id') uid: string, @Param('novelId') novelId: string) {
    return this.narrativeService.getOpenDebts(uid, novelId);
  }

  @Post(':novelId/narrative/debts/:debtId/close')
  closeDebt(
    @CurrentUser('id') uid: string,
    @Param('novelId') novelId: string,
    @Param('debtId') debtId: string,
  ) {
    return this.narrativeService.closeDebt(uid, novelId, debtId);
  }

  @Post(':novelId/narrative/debts')
  createDebt(
    @CurrentUser('id') uid: string,
    @Param('novelId') novelId: string,
    @Body() body: { chapterNumber: number; description: string; deadline?: number; priority?: string },
  ) {
    return this.narrativeService.createDebt(uid, novelId, body.chapterNumber, body.description, body.deadline, body.priority);
  }

  @Get(':novelId/narrative/debts/stats')
  getDebtStats(@CurrentUser('id') uid: string, @Param('novelId') novelId: string) {
    return this.narrativeService.getDebtStats(uid, novelId);
  }

  // ======================== NI: Narrative State Lock ========================

  @Get(':novelId/narrative/state-lock')
  getStateLock(
    @CurrentUser('id') uid: string,
    @Param('novelId') novelId: string,
    @Query('chapter') chapter: string,
  ) {
    return this.narrativeService.getStateLock(uid, novelId, parseInt(chapter));
  }

  @Post(':novelId/narrative/state-lock/build')
  buildStateLock(
    @CurrentUser('id') uid: string,
    @Param('novelId') novelId: string,
    @Body() body: { chapterNumber: number },
  ) {
    return this.narrativeService.buildStateLock(uid, novelId, body.chapterNumber);
  }
}
