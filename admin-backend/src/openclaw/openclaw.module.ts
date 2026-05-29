/**
 * OpenClaw 配置模块
 *
 * 功能：OpenClaw Gateway 配置管理（Token 获取等）
 */
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { OpenclawConfig } from './openclaw-config.entity';
import { OpenclawService } from './openclaw.service';
import { OpenclawController } from './openclaw.controller';

@Module({
  imports: [TypeOrmModule.forFeature([OpenclawConfig])],
  controllers: [OpenclawController],
  providers: [OpenclawService],
  exports: [OpenclawService],
})
export class OpenclawModule {}
