import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { CustomModel } from './custom-model.entity';
import { ProviderLabel } from './provider-label.entity';
import { CustomModelService } from './custom-model.service';
import { CustomModelController } from './custom-model.controller';
import { Channel } from '../channels/channel.entity';
import { Token } from '../tokens/token.entity';

@Module({
  imports: [TypeOrmModule.forFeature([CustomModel, ProviderLabel, Channel, Token])],
  controllers: [CustomModelController],
  providers: [CustomModelService],
  exports: [CustomModelService],
})
export class CustomModelModule {}
