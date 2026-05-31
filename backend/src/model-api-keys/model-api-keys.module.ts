import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ModelApiKey } from './model-api-key.entity';
import { ModelApiKeysService } from './model-api-keys.service';
import { ModelApiKeysController } from './model-api-keys.controller';

@Module({
  imports: [TypeOrmModule.forFeature([ModelApiKey])],
  controllers: [ModelApiKeysController],
  providers: [ModelApiKeysService],
  exports: [ModelApiKeysService],
})
export class ModelApiKeysModule {}
