import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { WorldSetting } from './entities/world-setting.entity';
import { Project } from '../projects/entities/project.entity';
import { WorldbuildingService } from './worldbuilding.service';
import { WorldbuildingController } from './worldbuilding.controller';

@Module({
  imports: [TypeOrmModule.forFeature([WorldSetting, Project])],
  controllers: [WorldbuildingController],
  providers: [WorldbuildingService],
  exports: [WorldbuildingService],
})
export class WorldbuildingModule {}
