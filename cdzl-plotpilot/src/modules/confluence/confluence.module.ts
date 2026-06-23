import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ConfluenceService } from './confluence.service';
import { ConfluenceController } from './confluence.controller';
import { ConfluencePoint } from './entities/confluence-point.entity';
import { Novel } from '../novels/entities/novel.entity';

@Module({
  imports: [TypeOrmModule.forFeature([ConfluencePoint, Novel])],
  controllers: [ConfluenceController],
  providers: [ConfluenceService],
  exports: [ConfluenceService],
})
export class ConfluenceModule {}
