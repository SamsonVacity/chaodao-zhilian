import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Model } from './model.entity';
import { ModelsService } from './models.service';
import { ModelsController } from './models.controller';
import { SettingsController } from './settings.controller';
import { CustomModelModule } from './custom-model.module';

@Module({
  imports: [TypeOrmModule.forFeature([Model]), CustomModelModule],
  controllers: [ModelsController, SettingsController],
  providers: [ModelsService],
  exports: [ModelsService],
})
export class ModelsModule {}
