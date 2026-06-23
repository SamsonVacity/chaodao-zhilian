import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AntiAiController } from './anti-ai.controller';
import { AntiAiService } from './anti-ai.service';
import { AntiAiRule } from './entities/anti-ai-rule.entity';
import { AntiAiWhitelist } from './entities/anti-ai-whitelist.entity';
import { AntiAiScan } from './entities/anti-ai-scan.entity';
import { Novel } from '../novels/entities/novel.entity';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      AntiAiRule,
      AntiAiWhitelist,
      AntiAiScan,
      Novel,
    ]),
  ],
  controllers: [AntiAiController],
  providers: [AntiAiService],
  exports: [AntiAiService],
})
export class AntiAiModule {}
