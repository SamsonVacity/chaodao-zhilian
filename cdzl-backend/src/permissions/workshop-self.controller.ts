import { Controller, Get, Header, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation } from '@nestjs/swagger';
import { Param, ParseUUIDPipe } from '@nestjs/common';
import { Roles } from '../common/guards/jwt-auth.guard';
import { PermissionsService } from './permissions.service';
import { workshopSummary } from './workshop-access.guard';

@ApiBearerAuth()
@Controller('permissions/me')
export class WorkshopSelfController {
  constructor(private readonly permissions: PermissionsService) {}

  @Get('workshops')
  @Header('Cache-Control', 'private, no-store')
  @ApiOperation({ summary: '查询当前账号的工坊访问权限' })
  async workshops(@Req() req: { user?: { id?: string } }) {
    return workshopSummary(this.permissions, req.user?.id ?? '');
  }
}

/** Administrators see the same effective permissions as the account, not its private resources. */
@ApiBearerAuth()
@Roles('admin')
@Controller('admin/workshop-access')
export class WorkshopAdminController {
  constructor(private readonly permissions: PermissionsService) {}

  @Get(':userId')
  @Header('Cache-Control', 'private, no-store')
  @ApiOperation({ summary: '核对指定账号当前生效的工坊权限' })
  async workshops(@Param('userId', new ParseUUIDPipe()) userId: string) {
    return workshopSummary(this.permissions, userId);
  }
}
