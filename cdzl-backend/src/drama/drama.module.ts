import { Module } from '@nestjs/common';
import { DramaController } from './drama.controller';
import { DramaService } from './drama.service';
import { AuditModule } from '../audit/audit.module';

/**
 * 短剧工坊：项目的增删改查 + AI 生产。
 *
 * 数据仍然全部落在 .88 上的 cdzl-drama sidecar（文件系统里的中文五件套），
 * 本模块不建业务表 —— 建了就等于出现第二套状态机。
 * AuditModule 是为了把写操作记进审计日志（AI 生成、改剧名、删分集等）。
 */
@Module({
  imports: [AuditModule],
  controllers: [DramaController],
  providers: [DramaService],
  exports: [DramaService],
})
export class DramaModule {}
