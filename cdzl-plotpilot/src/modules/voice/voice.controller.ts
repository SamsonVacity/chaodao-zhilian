import {
  Controller,
  Get,
  Post,
  Delete,
  Param,
  Body,
  Query,
} from '@nestjs/common';
import { VoiceService } from './voice.service';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { CreateSampleDto } from './dto/create-sample.dto';
import { GenerateFingerprintDto } from './dto/generate-fingerprint.dto';
import { ScoreDriftDto } from './dto/score-drift.dto';

@Controller('novels/:novelId')
export class VoiceController {
  constructor(private readonly voiceService: VoiceService) {}

  // ======================== Voice Samples ========================

  @Get('voice/samples')
  listSamples(
    @CurrentUser('id') uid: string,
    @Param('novelId') novelId: string,
  ) {
    return this.voiceService.listSamples(uid, novelId);
  }

  @Post('voice/samples')
  createSample(
    @CurrentUser('id') uid: string,
    @Param('novelId') novelId: string,
    @Body() dto: CreateSampleDto,
  ) {
    return this.voiceService.createSample(uid, novelId, dto);
  }

  @Delete('voice/samples/:sampleId')
  deleteSample(
    @CurrentUser('id') uid: string,
    @Param('novelId') novelId: string,
    @Param('sampleId') sampleId: string,
  ) {
    return this.voiceService.deleteSample(uid, novelId, sampleId);
  }

  // ======================== Voice Fingerprint ========================

  @Get('voice/fingerprint')
  getLatestFingerprint(
    @CurrentUser('id') uid: string,
    @Param('novelId') novelId: string,
  ) {
    return this.voiceService.getLatestFingerprint(uid, novelId);
  }

  @Post('voice/fingerprint')
  generateFingerprint(
    @CurrentUser('id') uid: string,
    @Param('novelId') novelId: string,
    @Body() dto: GenerateFingerprintDto,
  ) {
    return this.voiceService.generateFingerprint(uid, novelId, dto);
  }

  // ======================== Style Drift ========================

  @Post('voice/drift/score')
  scoreDrift(
    @CurrentUser('id') uid: string,
    @Param('novelId') novelId: string,
    @Body() dto: ScoreDriftDto,
  ) {
    return this.voiceService.scoreDrift(uid, novelId, dto);
  }

  @Get('voice/drift')
  getDriftReport(
    @CurrentUser('id') uid: string,
    @Param('novelId') novelId: string,
    @Query('chapter_number') chapterNumber?: string,
  ) {
    return this.voiceService.getDriftReport(
      uid,
      novelId,
      chapterNumber ? parseInt(chapterNumber) : undefined,
    );
  }
}
