import { Controller, Get, Header, Req, ServiceUnavailableException, UnauthorizedException } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { resourceBalances } from './balances';

@Controller('resources/me')
export class ResourceSelfController {
  constructor(private readonly db: DataSource) {}

  @Get('balances')
  @Header('Cache-Control', 'private, no-store')
  async balances(@Req() req: { user?: { id?: string } }) {
    const owner = req.user?.id;
    if (typeof owner !== 'string' || !owner.trim()) throw new UnauthorizedException();
    try {
      return await resourceBalances(this.db.manager, owner);
    } catch {
      // Missing schema and unavailable storage are not zero usage.
      throw new ServiceUnavailableException('资源账本暂不可用');
    }
  }
}
