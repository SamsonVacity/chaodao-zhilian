import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { VectorService } from './vector.service';
import { VectorController } from './vector.controller';
import { VectorIndex } from './entities/vector-index.entity';
import { VectorDocument } from './entities/vector-document.entity';
import { VectorSearchLog } from './entities/vector-search-log.entity';
import { Novel } from '../novels/entities/novel.entity';

@Module({
  imports: [TypeOrmModule.forFeature([VectorIndex, VectorDocument, VectorSearchLog, Novel])],
  controllers: [VectorController],
  providers: [VectorService],
  exports: [VectorService],
})
export class VectorModule {}
