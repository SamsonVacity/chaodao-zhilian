import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { PropsService } from './props.service';
import { PropsController } from './props.controller';
import { Prop } from './entities/prop.entity';
import { PropEvent } from './entities/prop-event.entity';
import { Novel } from '../novels/entities/novel.entity';

@Module({
  imports: [TypeOrmModule.forFeature([Prop, PropEvent, Novel])],
  controllers: [PropsController],
  providers: [PropsService],
  exports: [PropsService],
})
export class PropsModule {}
