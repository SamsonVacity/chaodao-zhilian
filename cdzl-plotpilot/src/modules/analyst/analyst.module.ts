import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AnalystController } from './analyst.controller';
import { AnalystService } from './analyst.service';
import { SubtextLedgerEntry } from './entities/subtext-ledger-entry.entity';
import { VoiceSample } from './entities/voice-sample.entity';
import { VoiceFingerprint } from './entities/voice-fingerprint.entity';
import { StyleScore } from './entities/style-score.entity';
import { Novel } from '../novels/entities/novel.entity';

@Module({
  imports: [TypeOrmModule.forFeature([SubtextLedgerEntry, VoiceSample, VoiceFingerprint, StyleScore, Novel])],
  controllers: [AnalystController],
  providers: [AnalystService],
  exports: [AnalystService],
})
export class AnalystModule {}
