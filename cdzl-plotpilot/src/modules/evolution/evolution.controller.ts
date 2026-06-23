import {
  Controller, Get, Post, Put, Delete, Param, Body, Query,
} from '@nestjs/common';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { EvolutionService } from './evolution.service';
import { CreateEvolutionDto, UpdateEvolutionDto, CreateEvolutionNodeDto } from './dto/create-evolution.dto';
import {
  GetStateDto, GetActionsDto, GateCheckDto, ApplyPatchDto, ReplayDto, CreateEvolutionActionDto,
} from './dto/evolution.dto';

@Controller('api/v1/plot/novels')
export class EvolutionController {
  constructor(private readonly evolutionService: EvolutionService) {}

  // ======================== Legacy Evolution Endpoints (kept for backward compat) ========================

  @Get('evolutions')
  findAll(@CurrentUser('id') uid: string, @Query('novelId') novelId: string) {
    return this.evolutionService.getActions(uid, novelId, 0);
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
  getState(@CurrentUser('id') uid: string, @Param('novelId') novelId: string, @Query('chapter') chapter: string) {
    return this.evolutionService.getState(uid, novelId, parseInt(chapter));
  }

  // ======================== NI: Evolution Actions ========================

  @Get(':novelId/evolution/actions')
  getActions(@CurrentUser('id') uid: string, @Param('novelId') novelId: string, @Query('chapter') chapter: string) {
    return this.evolutionService.getActions(uid, novelId, parseInt(chapter));
  }

  @Post(':novelId/evolution/actions')
  createAction(@CurrentUser('id') uid: string, @Param('novelId') novelId: string, @Body() dto: CreateEvolutionActionDto) {
    dto.novelId = novelId;
    return this.evolutionService.createAction(uid, dto);
  }

  @Post(':novelId/evolution/actions/extract')
  extractActions(
    @CurrentUser('id') uid: string,
    @Param('novelId') novelId: string,
    @Body() body: { chapterNumber: number; chapterText: string },
  ) {
    return this.evolutionService.extractActions(uid, novelId, body.chapterNumber, body.chapterText);
  }

  // ======================== NI: Gate Check ========================

  @Post(':novelId/evolution/gate-check')
  checkGate(@CurrentUser('id') uid: string, @Param('novelId') novelId: string, @Body() dto: GateCheckDto) {
    dto.novelId = novelId;
    return this.evolutionService.checkGate(uid, novelId, dto.chapterNumber, dto.outline);
  }

  @Get(':novelId/evolution/gate-reports')
  getGateReports(@CurrentUser('id') uid: string, @Param('novelId') novelId: string) {
    return this.evolutionService.getGateReports(uid, novelId);
  }

  @Get(':novelId/evolution/gate-report')
  getGateReport(@CurrentUser('id') uid: string, @Param('novelId') novelId: string, @Query('chapter') chapter: string) {
    return this.evolutionService.getGateReport(uid, novelId, parseInt(chapter));
  }

  // ======================== NI: Patch ========================

  @Post(':novelId/evolution/patch')
  applyPatch(@CurrentUser('id') uid: string, @Param('novelId') novelId: string, @Body() dto: ApplyPatchDto) {
    dto.novelId = novelId;
    return this.evolutionService.applyPatch(uid, novelId, dto.patch);
  }

  // ======================== NI: Replay ========================

  @Post(':novelId/evolution/replay')
  replay(@CurrentUser('id') uid: string, @Param('novelId') novelId: string, @Body() dto: ReplayDto) {
    dto.novelId = novelId;
    return this.evolutionService.replayToChapter(uid, novelId, dto.chapterNumber);
  }
}
