import { Module, Global } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Ability } from './ability.entity';
import { Channel } from '../channels/channel.entity';
import { AbilitiesService } from './abilities.service';

@Global()
@Module({
  imports: [TypeOrmModule.forFeature([Ability, Channel])],
  providers: [AbilitiesService],
  exports: [AbilitiesService],
})
export class AbilitiesModule {}
