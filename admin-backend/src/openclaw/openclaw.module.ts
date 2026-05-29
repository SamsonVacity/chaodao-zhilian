/**
 * OpenClaw 配置模块
 *
 * 功能：从 OpenClaw 配置文件读取 Gateway Token
 */
import { Module } from '@nestjs/common';
import { OpenclawService } from './openclaw.service';
import { OpenclawController } from './openclaw.controller';

@Module({
  controllers: [OpenclawController],
  providers: [OpenclawService],
  exports: [OpenclawService],
})
export class OpenclawModule {}
