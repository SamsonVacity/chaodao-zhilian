import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { TokenGrant } from './grant.entity';
import { GrantsService } from './grants.service';
import { GrantsController } from './grants.controller';
import { TokensModule } from '../tokens/tokens.module';
import { LogsModule } from '../logs/logs.module';

@Module({
  imports: [TypeOrmModule.forFeature([TokenGrant]), TokensModule, LogsModule],
  controllers: [GrantsController],
  providers: [GrantsService],
  exports: [GrantsService],
})
export class GrantsModule {}
