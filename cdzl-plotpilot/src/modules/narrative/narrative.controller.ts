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

@Controller('narrative')
@UseGuards(JwtAuthGuard)
export class NarrativeController {
  constructor(private readonly narrativeService: NarrativeService) {}

  // ======================== Narrative Analysis ========================

  /** Run a narrative analysis on a chapter */
  @Post('analyze')
  analyze(@Body() dto: CreateNarrativeAnalysisDto) {
    return this.narrativeService.analyze(dto);
  }

  /** List narrative analyses */
  @Get('analyses')
  findAnalyses(@Query('novelId') novelId?: string, @Query('chapterId') chapterId?: string) {
    return this.narrativeService.findAnalyses(novelId, chapterId);
  }

  /** Get analysis detail */
  @Get('analyses/:id')
  findOneAnalysis(@Param('id') id: string) {
    return this.narrativeService.findOneAnalysis(id);
  }

  // ======================== Narrative Beats ========================

  /** Create a narrative beat */
  @Post('beats')
  createBeat(@Body() dto: CreateBeatDto) {
    return this.narrativeService.createBeat(dto);
  }

  /** List beats */
  @Get('beats')
  findBeats(@Query('novelId') novelId?: string, @Query('chapterId') chapterId?: string) {
    return this.narrativeService.findBeats(novelId, chapterId);
  }

  /** Update a beat */
  @Put('beats/:id')
  updateBeat(@Param('id') id: string, @Body() dto: UpdateBeatDto) {
    return this.narrativeService.updateBeat(id, dto);
  }

  /** Delete a beat */
  @Delete('beats/:id')
  deleteBeat(@Param('id') id: string) {
    return this.narrativeService.deleteBeat(id);
  }

  /** Auto-generate beats for a chapter */
  @Post('beats/generate')
  generateBeats(@Body() dto: GenerateBeatsDto) {
    return this.narrativeService.generateBeats(dto);
  }

  /** Reorder beats */
  @Post('beats/reorder')
  reorderBeats(@Body() dto: ReorderBeatsDto) {
    return this.narrativeService.reorderBeats(dto);
  }

  /** Get tension curve data */
  @Get('tension/:novelId')
  getTensionCurve(@Param('novelId') novelId: string) {
    return this.narrativeService.getTensionCurve(novelId);
  }
}
