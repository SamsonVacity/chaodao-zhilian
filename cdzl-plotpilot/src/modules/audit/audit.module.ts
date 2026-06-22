import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuditController } from './audit.controller';
import { AuditService } from './audit.service';
import { AuditReport } from './entities/audit-report.entity';
import { AntiAIReport } from './entities/anti-ai-report.entity';
import { ClicheScan } from './entities/cliche-scan.entity';
import { ConflictDiagnostic } from './entities/conflict-diagnostic.entity';

@Module({
  imports: [TypeOrmModule.forFeature([AuditReport, AntiAIReport, ClicheScan, ConflictDiagnostic])],
  controllers: [AuditController],
  providers: [AuditService],
  exports: [AuditService],
})
export class AuditModule {}
