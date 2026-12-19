import { Controller, Delete, Get, Header, Param, Query, Req, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { AccountActivityReader, type ActivityPrincipal } from './account-activity-reader';
import { TokenBlacklist } from './token-blacklist';

type AuthenticatedRequest = { user: ActivityPrincipal };

@Controller('auth')
@UseGuards(AuthGuard('jwt'))
export class AccountActivityController {
  constructor(
    private readonly reader: AccountActivityReader,
    private readonly blacklist: TokenBlacklist,
  ) {}

  @Get('login-history')
  @Header('Cache-Control', 'private, no-store')
  history(
    @Req() request: AuthenticatedRequest,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    return this.reader.history(request.user, page, limit);
  }

  @Get('sessions')
  @Header('Cache-Control', 'private, no-store')
  sessions(@Req() request: AuthenticatedRequest) {
    return this.reader.sessions(request.user);
  }

  @Delete('sessions/:id')
  @Header('Cache-Control', 'private, no-store')
  revoke(@Req() request: AuthenticatedRequest, @Param('id') publicId: string) {
    return this.reader.revoke(request.user, publicId, family => this.blacklist.revokeFamily(family));
  }
}
