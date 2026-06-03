/**
 * 操作审计模块
 *
 * 功能：操作日志记录和查询
 */
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuditLog } from './entities/audit-log.entity';
import { AuditService } from './audit.service';
import { AuditController } from './audit.controller';
import { AuditGateway } from './gateways/audit.gateway';

@Module({
  imports: [TypeOrmModule.forFeature([AuditLog])],
  controllers: [AuditController],
  providers: [AuditService, AuditGateway],
  exports: [AuditService, AuditGateway],
})
export class AuditModule {}
