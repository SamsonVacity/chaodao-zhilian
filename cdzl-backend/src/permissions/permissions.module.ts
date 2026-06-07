import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { PermissionsController } from './permissions.controller';
import { AdminPermissionsController } from './admin-permissions.controller';
import { PermissionsService } from './permissions.service';
import { ServicePermission } from './entities/service-permission.entity';

@Module({
  imports: [TypeOrmModule.forFeature([ServicePermission])],
  controllers: [PermissionsController, AdminPermissionsController],
  providers: [PermissionsService],
  exports: [PermissionsService],
})
export class PermissionsModule {}
