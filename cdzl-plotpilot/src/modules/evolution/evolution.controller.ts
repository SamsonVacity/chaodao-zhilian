import {
  Controller, Get, Post, Put, Delete, Param, Body, Query, UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { EvolutionService } from './evolution.service';
import { CreateEvolutionDto, UpdateEvolutionDto, CreateEvolutionNodeDto } from './dto/create-evolution.dto';
import {
  GetStateDto, GetActionsDto, GateCheckDto, ApplyPatchDto, ReplayDto, CreateEvolutionActionDto,
} from './dto/evolution.dto';

@Controller('api/v1/plot/novels')
@UseGuards(JwtAuthGuard)
export class EvolutionController {
  constructor(private readonly evolutionService: EvolutionService) {}

  // ======================== Legacy Evolution Endpoints (kept for backward compat) ========================

  @Get('evolutions')
  findAll(@Query('novelId') novelId: string) {
    return this.evolutionService.getActions(novelId, 0);
  }

  @Get('evolutions/:id')
  findOne(@Param('id') id: string) {
    return { id, message: 'Use new NI endpoints for evolution data' };
  }

  @Post('evolutions')
  create(@Body() dto: CreateEvolutionDto) {
    return { message: 'Evolution CRUD moved to legacy, use NI endpoints' };
  }

  @Put('evolutions/:id')
  update(@Param('id') id: string, @Body() dto: UpdateEvolutionDto) {
    return { id, message: 'Updated via legacy endpoint' };
  }

  @Delete('evolutions/:id')
  remove(@Param('id') id: string) {
    return { id, message: 'Removed via legacy endpoint' };
  }

  @Post('evolutions/:id/branch')
  forkBranch(@Param('id') id: string, @Body() dto: CreateEvolutionDto) {
    return { id, message: 'Branch forked' };
  }

  @Post('evolutions/:id/activate')
  activateBranch(@Param('id') id: string) {
    return { id, message: 'Branch activated' };
  }

  @Post('evolutions/:id/nodes')
  addNode(@Param('id') id: string, @Body() dto: CreateEvolutionNodeDto) {
    return { id, message: 'Node added' };
  }

  @Get('evolutions/:id/nodes')
  listNodes(@Param('id') id: string) {
    return { id, nodes: [] };
  }

  @Get('evolutions/:id/tree')
  getTree(@Param('id') id: string) {
    return { id, tree: [] };
  }

  // ======================== NI: Evolution State ========================

  @Get(':novelId/evolution/state')
  getState(@Param('novelId') novelId: string, @Query('chapter') chapter: string) {
    return this.evolutionService.getState(novelId, parseInt(chapter));
  }

  // ======================== NI: Evolution Actions ========================

  @Get(':novelId/evolution/actions')
  getActions(@Param('novelId') novelId: string, @Query('chapter') chapter: string) {
    return this.evolutionService.getActions(novelId, parseInt(chapter));
  }

  @Post(':novelId/evolution/actions')
  createAction(@Param('novelId') novelId: string, @Body() dto: CreateEvolutionActionDto) {
    dto.novelId = novelId;
    return this.evolutionService.createAction(dto);
  }

  @Post(':novelId/evolution/actions/extract')
  extractActions(
    @Param('novelId') novelId: string,
    @Body() body: { chapterNumber: number; chapterText: string },
  ) {
    return this.evolutionService.extractActions(novelId, body.chapterNumber, body.chapterText);
  }

  // ======================== NI: Gate Check ========================

  @Post(':novelId/evolution/gate-check')
  checkGate(@Param('novelId') novelId: string, @Body() dto: GateCheckDto) {
    dto.novelId = novelId;
    return this.evolutionService.checkGate(novelId, dto.chapterNumber, dto.outline);
  }

  @Get(':novelId/evolution/gate-reports')
  getGateReports(@Param('novelId') novelId: string) {
    return this.evolutionService.getGateReports(novelId);
  }

  @Get(':novelId/evolution/gate-report')
  getGateReport(@Param('novelId') novelId: string, @Query('chapter') chapter: string) {
    return this.evolutionService.getGateReport(novelId, parseInt(chapter));
  }

  // ======================== NI: Patch ========================

  @Post(':novelId/evolution/patch')
  applyPatch(@Param('novelId') novelId: string, @Body() dto: ApplyPatchDto) {
    dto.novelId = novelId;
    return this.evolutionService.applyPatch(novelId, dto.patch);
  }

  // ======================== NI: Replay ========================

  @Post(':novelId/evolution/replay')
  replay(@Param('novelId') novelId: string, @Body() dto: ReplayDto) {
    dto.novelId = novelId;
    return this.evolutionService.replayToChapter(novelId, dto.chapterNumber);
  }
}
