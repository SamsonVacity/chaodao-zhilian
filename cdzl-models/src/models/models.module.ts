import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Model } from './model.entity';
import { ModelsService } from './models.service';
import { ModelsController } from './models.controller';
import { SettingsController } from './settings.controller';

@Module({
  imports: [TypeOrmModule.forFeature([Model])],
  controllers: [ModelsController, SettingsController],
  providers: [ModelsService],
  exports: [ModelsService],
})
export class ModelsModule {}
