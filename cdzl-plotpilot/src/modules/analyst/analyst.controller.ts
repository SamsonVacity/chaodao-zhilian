import {
  Controller, Get, Post, Put, Delete, Param, Body, Query,
} from '@nestjs/common';
import { AnalystService } from './analyst.service';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import {
  CreateSubtextEntryDto, UpdateSubtextEntryDto,
  CreateVoiceSampleDto, ScoreChapterStyleDto,
} from './dto/create-analyst.dto';

@Controller('api/v1/plot/novels')
export class AnalystController {
  constructor(private readonly analystService: AnalystService) {}

  // ========== Foreshadow Ledger ==========

  @Post(':novelId/foreshadow-ledger')
  createEntry(
    @CurrentUser('id') uid: string,
    @Param('novelId') novelId: string,
    @Body() dto: CreateSubtextEntryDto,
  ) {
    dto.novelId = novelId;
    return this.analystService.createEntry(uid, dto);
  }

  @Get(':novelId/foreshadow-ledger')
  listEntries(
    @CurrentUser('id') uid: string,
    @Param('novelId') novelId: string,
    @Query('status') status?: string,
  ) {
    return this.analystService.listEntries(uid, novelId, status);
  }

  @Get(':novelId/foreshadow-ledger/:entryId')
  getEntry(
    @CurrentUser('id') uid: string,
    @Param('novelId') novelId: string,
    @Param('entryId') entryId: string,
  ) {
    return this.analystService.getEntry(uid, novelId, entryId);
  }

  @Put(':novelId/foreshadow-ledger/:entryId')
  updateEntry(
    @CurrentUser('id') uid: string,
    @Param('novelId') novelId: string,
    @Param('entryId') entryId: string,
    @Body() dto: UpdateSubtextEntryDto,
  ) {
    return this.analystService.updateEntry(uid, novelId, entryId, dto);
  }

  @Delete(':novelId/foreshadow-ledger/:entryId')
  deleteEntry(
    @CurrentUser('id') uid: string,
    @Param('novelId') novelId: string,
    @Param('entryId') entryId: string,
  ) {
    return this.analystService.deleteEntry(uid, novelId, entryId);
  }

  // ========== Narrative State ==========

  @Get(':novelId/entities/:entityId/state')
  getEntityState(
    @CurrentUser('id') uid: string,
    @Param('novelId') novelId: string,
    @Param('entityId') entityId: string,
    @Query('chapter') chapter: string,
  ) {
    return this.analystService.getEntityState(uid, novelId, entityId, parseInt(chapter));
  }

  // ========== Voice Analysis ==========

  @Post(':novelId/voice/samples')
  createVoiceSample(
    @CurrentUser('id') uid: string,
    @Param('novelId') novelId: string,
    @Body() dto: CreateVoiceSampleDto,
  ) {
    dto.novelId = novelId;
    return this.analystService.createVoiceSample(uid, dto);
  }

  @Get(':novelId/voice/fingerprint')
  getVoiceFingerprint(
    @CurrentUser('id') uid: string,
    @Param('novelId') novelId: string,
    @Query('povCharacterId') povCharacterId?: string,
  ) {
    return this.analystService.getVoiceFingerprint(uid, novelId, povCharacterId);
  }

  @Post(':novelId/voice/drift/score')
  scoreDrift(
    @CurrentUser('id') uid: string,
    @Param('novelId') novelId: string,
    @Body() dto: ScoreChapterStyleDto,
  ) {
    dto.novelId = novelId;
    return this.analystService.scoreChapterStyle(uid, dto);
  }

  @Get(':novelId/voice/drift')
  getDriftReport(
    @CurrentUser('id') uid: string,
    @Param('novelId') novelId: string,
  ) {
    return this.analystService.getDriftReport(uid, novelId);
  }
}
