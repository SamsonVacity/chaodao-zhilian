import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Outline } from './entities/outline.entity';
import { Project } from '../projects/entities/project.entity';
import { OutlinesService } from './outlines.service';
import { OutlinesController } from './outlines.controller';

@Module({
  imports: [TypeOrmModule.forFeature([Outline, Project])],
  controllers: [OutlinesController],
  providers: [OutlinesService],
  exports: [OutlinesService],
})
export class OutlinesModule {}
