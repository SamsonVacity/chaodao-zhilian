import { Module } from '@nestjs/common';
import { DramaController } from './drama.controller';

/**
 * 短剧进度看板：只读，把 cdzl-drama sidecar 的扫描结果透传给前端。
 * 没有 service / entity —— 这里不碰业务库，也不写任何项目文件。
 */
@Module({
  controllers: [DramaController],
})
export class DramaModule {}
