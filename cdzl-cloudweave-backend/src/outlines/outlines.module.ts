import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Outline } from './entities/outline.entity';
import { Character } from '../characters/entities/character.entity';
import { AiModule } from '../ai/ai.module';
import { CommonModule } from '../common/common.module';
import { OutlinesService } from './outlines.service';
import { OutlinesController } from './outlines.controller';

@Module({
  imports: [TypeOrmModule.forFeature([Outline, Character]), AiModule, CommonModule],
  controllers: [OutlinesController],
  providers: [OutlinesService],
  exports: [OutlinesService],
})
export class OutlinesModule {}
