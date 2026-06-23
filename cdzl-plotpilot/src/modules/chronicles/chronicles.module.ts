import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ChroniclesService } from './chronicles.service';
import { ChroniclesController } from './chronicles.controller';
import { ChronicleEvent } from './entities/chronicle-event.entity';
import { ChronicleSnapshot } from './entities/chronicle-snapshot.entity';
import { Novel } from '../novels/entities/novel.entity';

@Module({
  imports: [TypeOrmModule.forFeature([ChronicleEvent, ChronicleSnapshot, Novel])],
  controllers: [ChroniclesController],
  providers: [ChroniclesService],
  exports: [ChroniclesService],
})
export class ChroniclesModule {}
