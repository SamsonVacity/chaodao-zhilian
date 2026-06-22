import { Controller, Get, Post, Put, Delete, Param, Body, Query, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { NarrativeService } from './narrative.service';
import {
  CreateNarrativeAnalysisDto,
  CreateBeatDto,
  UpdateBeatDto,
  GenerateBeatsDto,
  ReorderBeatsDto,
} from './dto/narrative.dto';

@Controller('api/v1/plot/novels')
@UseGuards(JwtAuthGuard)
export class NarrativeController {
  constructor(private readonly narrativeService: NarrativeService) {}

  // ======================== Narrative Analysis (Existing) ========================

  @Post('narrative/analyze')
  analyze(@Body() dto: CreateNarrativeAnalysisDto) {
    return this.narrativeService.analyze(dto);
  }

  @Get('narrative/analyses')
  findAnalyses(@Query('novelId') novelId?: string, @Query('chapterId') chapterId?: string) {
    return this.narrativeService.findAnalyses(novelId, chapterId);
  }

  @Get('narrative/analyses/:id')
  findOneAnalysis(@Param('id') id: string) {
    return this.narrativeService.findOneAnalysis(id);
  }

  // ======================== Narrative Beats (Existing) ========================

  @Post('narrative/beats')
  createBeat(@Body() dto: CreateBeatDto) {
    return this.narrativeService.createBeat(dto);
  }

  @Get('narrative/beats')
  findBeats(@Query('novelId') novelId?: string, @Query('chapterId') chapterId?: string) {
    return this.narrativeService.findBeats(novelId, chapterId);
  }

  @Put('narrative/beats/:id')
  updateBeat(@Param('id') id: string, @Body() dto: UpdateBeatDto) {
    return this.narrativeService.updateBeat(id, dto);
  }

  @Delete('narrative/beats/:id')
  deleteBeat(@Param('id') id: string) {
    return this.narrativeService.deleteBeat(id);
  }

  @Post('narrative/beats/generate')
  generateBeats(@Body() dto: GenerateBeatsDto) {
    return this.narrativeService.generateBeats(dto);
  }

  @Post('narrative/beats/reorder')
  reorderBeats(@Body() dto: ReorderBeatsDto) {
    return this.narrativeService.reorderBeats(dto);
  }

  @Get('narrative/tension/:novelId')
  getTensionCurve(@Param('novelId') novelId: string) {
    return this.narrativeService.getTensionCurve(novelId);
  }

  // ======================== NI: Narrative Facts ========================

  @Post(':novelId/narrative/facts/extract')
  extractFacts(
    @Param('novelId') novelId: string,
    @Body() body: { chapterNumber: number; content: string },
  ) {
    return this.narrativeService.extractFacts(novelId, body.chapterNumber, body.content);
  }

  @Get(':novelId/narrative/facts')
  getFacts(
    @Param('novelId') novelId: string,
    @Query('chapter') chapter?: string,
  ) {
    return this.narrativeService.getFacts(novelId, chapter ? parseInt(chapter) : undefined);
  }

  @Get(':novelId/narrative/facts/stats')
  getFactStats(@Param('novelId') novelId: string) {
    return this.narrativeService.getFactStats(novelId);
  }

  // ======================== NI: Narrative Debts ========================

  @Get(':novelId/narrative/debts')
  getDebts(@Param('novelId') novelId: string) {
    return this.narrativeService.getDebts(novelId);
  }

  @Get(':novelId/narrative/debts/open')
  getOpenDebts(@Param('novelId') novelId: string) {
    return this.narrativeService.getOpenDebts(novelId);
  }

  @Post(':novelId/narrative/debts/:debtId/close')
  closeDebt(@Param('novelId') novelId: string, @Param('debtId') debtId: string) {
    return this.narrativeService.closeDebt(novelId, debtId);
  }

  @Post(':novelId/narrative/debts')
  createDebt(
    @Param('novelId') novelId: string,
    @Body() body: { chapterNumber: number; description: string; deadline?: number; priority?: string },
  ) {
    return this.narrativeService.createDebt(novelId, body.chapterNumber, body.description, body.deadline, body.priority);
  }

  @Get(':novelId/narrative/debts/stats')
  getDebtStats(@Param('novelId') novelId: string) {
    return this.narrativeService.getDebtStats(novelId);
  }

  // ======================== NI: Narrative State Lock ========================

  @Get(':novelId/narrative/state-lock')
  getStateLock(
    @Param('novelId') novelId: string,
    @Query('chapter') chapter: string,
  ) {
    return this.narrativeService.getStateLock(novelId, parseInt(chapter));
  }

  @Post(':novelId/narrative/state-lock/build')
  buildStateLock(
    @Param('novelId') novelId: string,
    @Body() body: { chapterNumber: number },
  ) {
    return this.narrativeService.buildStateLock(novelId, body.chapterNumber);
  }
}
