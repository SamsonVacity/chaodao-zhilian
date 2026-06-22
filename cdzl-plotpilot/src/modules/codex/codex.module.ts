import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { CodexService } from './codex.service';
import { CodexController } from './codex.controller';
import { CodexEntry } from './entities/codex-entry.entity';
import { Novel } from '../novels/entities/novel.entity';

@Module({
  imports: [TypeOrmModule.forFeature([CodexEntry, Novel])],
  controllers: [CodexController],
  providers: [CodexService],
  exports: [CodexService],
})
export class CodexModule {}
