import { Module } from '@nestjs/common';
import { CustomModelModule } from './custom-model.module';
import { ModelsService } from './models.service';
import { ModelsController } from './models.controller';
import { SettingsController } from './settings.controller';

@Module({
  imports: [CustomModelModule],
  controllers: [ModelsController, SettingsController],
  providers: [ModelsService],
  exports: [ModelsService],
})
export class ModelsModule {}
