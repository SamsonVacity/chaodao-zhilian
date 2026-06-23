import {
  Controller,
  Get,
  Post,
  Delete,
  Param,
  Body,
  Query,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { VoiceService } from './voice.service';
import { CreateSampleDto } from './dto/create-sample.dto';
import { GenerateFingerprintDto } from './dto/generate-fingerprint.dto';
import { ScoreDriftDto } from './dto/score-drift.dto';

@Controller('api/v1/novels/:novelId')
@UseGuards(JwtAuthGuard)
export class VoiceController {
  constructor(private readonly voiceService: VoiceService) {}

  // ======================== Voice Samples ========================

  @Get('voice/samples')
  listSamples(@Param('novelId') novelId: string) {
    return this.voiceService.listSamples(novelId);
  }

  @Post('voice/samples')
  createSample(
    @Param('novelId') novelId: string,
    @Body() dto: CreateSampleDto,
  ) {
    return this.voiceService.createSample(novelId, dto);
  }

  @Delete('voice/samples/:sampleId')
  deleteSample(
    @Param('novelId') novelId: string,
    @Param('sampleId') sampleId: string,
  ) {
    return this.voiceService.deleteSample(novelId, sampleId);
  }

  // ======================== Voice Fingerprint ========================

  @Get('voice/fingerprint')
  getLatestFingerprint(@Param('novelId') novelId: string) {
    return this.voiceService.getLatestFingerprint(novelId);
  }

  @Post('voice/fingerprint')
  generateFingerprint(
    @Param('novelId') novelId: string,
    @Body() dto: GenerateFingerprintDto,
  ) {
    return this.voiceService.generateFingerprint(novelId, dto);
  }

  // ======================== Style Drift ========================

  @Post('voice/drift/score')
  scoreDrift(
    @Param('novelId') novelId: string,
    @Body() dto: ScoreDriftDto,
  ) {
    return this.voiceService.scoreDrift(novelId, dto);
  }

  @Get('voice/drift')
  getDriftReport(
    @Param('novelId') novelId: string,
    @Query('chapter_number') chapterNumber?: string,
  ) {
    return this.voiceService.getDriftReport(
      novelId,
      chapterNumber ? parseInt(chapterNumber) : undefined,
    );
  }
}
