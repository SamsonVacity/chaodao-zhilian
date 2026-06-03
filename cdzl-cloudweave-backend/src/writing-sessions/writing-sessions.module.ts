import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { WritingSession } from './writing-session.entity';
import { WritingSessionsService } from './writing-sessions.service';
import { WritingSessionsController } from './writing-sessions.controller';

@Module({
  imports: [TypeOrmModule.forFeature([WritingSession])],
  controllers: [WritingSessionsController],
  providers: [WritingSessionsService],
  exports: [WritingSessionsService],
})
export class WritingSessionsModule {}
