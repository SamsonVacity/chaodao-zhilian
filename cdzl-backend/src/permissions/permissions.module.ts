import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { PermissionsController } from './permissions.controller';
import { AdminPermissionsController } from './admin-permissions.controller';
import { PermissionsService } from './permissions.service';
import { WorkshopAdminController, WorkshopSelfController } from './workshop-self.controller';
import { ServicePermission } from './entities/service-permission.entity';
import { AuditModule } from '../audit/audit.module';

@Module({
  imports: [TypeOrmModule.forFeature([ServicePermission]), AuditModule],
  controllers: [WorkshopSelfController, WorkshopAdminController, PermissionsController, AdminPermissionsController],
  providers: [PermissionsService],
  exports: [PermissionsService],
})
export class PermissionsModule {}
