import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { MacroRefactorController } from './macro-refactor.controller';
import { MacroRefactorService } from './macro-refactor.service';
import { MacroDiagnosisResult } from './entities/macro-diagnosis-result.entity';
import { NarrativeEvent } from './entities/narrative-event.entity';
import { Novel } from '../novels/entities/novel.entity';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      MacroDiagnosisResult,
      NarrativeEvent,
      Novel,
    ]),
  ],
  controllers: [MacroRefactorController],
  providers: [MacroRefactorService],
  exports: [MacroRefactorService],
})
export class MacroRefactorModule {}
