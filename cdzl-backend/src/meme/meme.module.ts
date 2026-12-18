import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { MemeAsset } from './entities/meme-asset.entity';
import { MemeGeneration } from './entities/meme-generation.entity';
import { MemeTemplate } from './entities/meme-template.entity';
import { MemeController } from './meme.controller';
import { MemeService } from './meme.service';
import { MemeSidecarService } from './meme-sidecar.service';

@Module({
  imports: [TypeOrmModule.forFeature([MemeTemplate, MemeAsset, MemeGeneration])],
  controllers: [MemeController],
  providers: [MemeService, MemeSidecarService],
  exports: [MemeService],
})
export class MemeModule {}
