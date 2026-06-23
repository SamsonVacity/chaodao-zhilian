import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { WorldlineController } from './worldline.controller';
import { WorldlineService } from './worldline.service';
import { NovelCheckpoint } from './entities/novel-checkpoint.entity';
import { NovelBranch } from './entities/novel-branch.entity';
import { Novel } from '../novels/entities/novel.entity';

@Module({
  imports: [
    TypeOrmModule.forFeature([NovelCheckpoint, NovelBranch, Novel]),
  ],
  controllers: [WorldlineController],
  providers: [WorldlineService],
  exports: [WorldlineService],
})
export class WorldlineModule {}
