import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { MemoryService } from './memory.service';
import { MemoryController } from './memory.controller';
import { Memory } from './entities/memory.entity';
import { MemoryAtom } from './entities/memory-atom.entity';
import { CharacterProjection } from './entities/character-projection.entity';
import { ContextCompilation } from './entities/context-compilation.entity';
import { Novel } from '../novels/entities/novel.entity';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      Memory, MemoryAtom, CharacterProjection, ContextCompilation,
      Novel,
    ]),
  ],
  controllers: [MemoryController],
  providers: [MemoryService],
  exports: [MemoryService],
})
export class MemoryModule {}
