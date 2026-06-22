import {
  Controller, Get, Post, Put, Delete, Param, Body, Query, UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { AnalystService } from './analyst.service';
import {
  CreateSubtextEntryDto, UpdateSubtextEntryDto,
  CreateVoiceSampleDto, ScoreChapterStyleDto,
} from './dto/create-analyst.dto';

@Controller('api/v1/plot/novels')
@UseGuards(JwtAuthGuard)
export class AnalystController {
  constructor(private readonly analystService: AnalystService) {}

  // ========== Foreshadow Ledger ==========

  @Post(':novelId/foreshadow-ledger')
  createEntry(@Param('novelId') novelId: string, @Body() dto: CreateSubtextEntryDto) {
    dto.novelId = novelId;
    return this.analystService.createEntry(dto);
  }

  @Get(':novelId/foreshadow-ledger')
  listEntries(@Param('novelId') novelId: string, @Query('status') status?: string) {
    return this.analystService.listEntries(novelId, status);
  }

  @Get(':novelId/foreshadow-ledger/:entryId')
  getEntry(@Param('novelId') novelId: string, @Param('entryId') entryId: string) {
    return this.analystService.getEntry(novelId, entryId);
  }

  @Put(':novelId/foreshadow-ledger/:entryId')
  updateEntry(
    @Param('novelId') novelId: string,
    @Param('entryId') entryId: string,
    @Body() dto: UpdateSubtextEntryDto,
  ) {
    return this.analystService.updateEntry(novelId, entryId, dto);
  }

  @Delete(':novelId/foreshadow-ledger/:entryId')
  deleteEntry(@Param('novelId') novelId: string, @Param('entryId') entryId: string) {
    return this.analystService.deleteEntry(novelId, entryId);
  }

  // ========== Narrative State ==========

  @Get(':novelId/entities/:entityId/state')
  getEntityState(
    @Param('novelId') novelId: string,
    @Param('entityId') entityId: string,
    @Query('chapter') chapter: string,
  ) {
    return this.analystService.getEntityState(novelId, entityId, parseInt(chapter));
  }

  // ========== Voice Analysis ==========

  @Post(':novelId/voice/samples')
  createVoiceSample(@Param('novelId') novelId: string, @Body() dto: CreateVoiceSampleDto) {
    dto.novelId = novelId;
    return this.analystService.createVoiceSample(dto);
  }

  @Get(':novelId/voice/fingerprint')
  getVoiceFingerprint(
    @Param('novelId') novelId: string,
    @Query('povCharacterId') povCharacterId?: string,
  ) {
    return this.analystService.getVoiceFingerprint(novelId, povCharacterId);
  }

  @Post(':novelId/voice/drift/score')
  scoreDrift(@Param('novelId') novelId: string, @Body() dto: ScoreChapterStyleDto) {
    dto.novelId = novelId;
    return this.analystService.scoreChapterStyle(dto);
  }

  @Get(':novelId/voice/drift')
  getDriftReport(@Param('novelId') novelId: string) {
    return this.analystService.getDriftReport(novelId);
  }
}
