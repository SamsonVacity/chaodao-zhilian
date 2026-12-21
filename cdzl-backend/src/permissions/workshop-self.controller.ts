import { Controller, Get, Header, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation } from '@nestjs/swagger';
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
