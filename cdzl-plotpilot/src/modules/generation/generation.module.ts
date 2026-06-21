import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { GenerationService } from './generation.service';
import { GenerationController } from './generation.controller';
import { GenerationRun } from './entities/generation-run.entity';
import { GenerationPreset } from './entities/generation-preset.entity';
import { GenerationTemplate } from './entities/generation-template.entity';
import { Novel } from '../novels/entities/novel.entity';

@Module({
  imports: [TypeOrmModule.forFeature([GenerationRun, GenerationPreset, GenerationTemplate, Novel])],
  controllers: [GenerationController],
  providers: [GenerationService],
  exports: [GenerationService],
})
export class GenerationModule {}
