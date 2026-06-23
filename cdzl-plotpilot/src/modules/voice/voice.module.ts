import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { VoiceService } from './voice.service';
import { VoiceController } from './voice.controller';
import { VoiceSample } from './entities/voice-sample.entity';
import { VoiceFingerprint } from './entities/voice-fingerprint.entity';
import { StyleDrift } from './entities/style-drift.entity';
import { Novel } from '../novels/entities/novel.entity';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      VoiceSample,
      VoiceFingerprint,
      StyleDrift,
      Novel,
    ]),
  ],
  controllers: [VoiceController],
  providers: [VoiceService],
  exports: [VoiceService],
})
export class VoiceModule {}
