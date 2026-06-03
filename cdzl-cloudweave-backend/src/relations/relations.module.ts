import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { CharacterRelation } from './entities/relation.entity';
import { Project } from '../projects/entities/project.entity';
import { RelationsService } from './relations.service';
import { RelationsController } from './relations.controller';

@Module({
  imports: [TypeOrmModule.forFeature([CharacterRelation, Project])],
  controllers: [RelationsController],
  providers: [RelationsService],
  exports: [RelationsService],
})
export class RelationsModule {}
