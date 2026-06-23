import { Controller, Get, Post, Param, Body } from '@nestjs/common';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { AuditService } from './audit.service';

@Controller('api/v1/plot/novels/:novelId/audit')
export class AuditController {
  constructor(private readonly service: AuditService) {}

  @Post('run')
  async runAudit(@CurrentUser('id') uid: string, @Param('novelId') novelId: string, @Body() body: any) {
    const data = await this.service.runAudit(uid, novelId, body);
    return { code: 200, data };
  }

  @Get('report/:chapterNumber')
  async getReport(@CurrentUser('id') uid: string, @Param('novelId') novelId: string, @Param('chapterNumber') cn: string) {
    const data = await this.service.getAuditReport(uid, novelId, parseInt(cn, 10));
    return { code: 200, data };
  }

  @Post('anti-ai')
  async antiAI(@CurrentUser('id') uid: string, @Param('novelId') novelId: string, @Body() body: any) {
    const data = await this.service.scanForAI(uid, novelId, body);
    return { code: 200, data };
  }

  @Post('cliches')
  async cliches(@CurrentUser('id') uid: string, @Param('novelId') novelId: string, @Body() body: any) {
    const data = await this.service.scanCliches(uid, novelId, body);
    return { code: 200, data };
  }

  @Post('conflicts')
  async conflicts(@CurrentUser('id') uid: string, @Param('novelId') novelId: string, @Body() body: any) {
    const data = await this.service.diagnoseConflicts(uid, novelId, body);
    return { code: 200, data };
  }

  @Get('history')
  async history(@CurrentUser('id') uid: string, @Param('novelId') novelId: string) {
    const data = await this.service.getAuditHistory(uid, novelId);
    return { code: 200, data };
  }

  @Get('improvement/:chapterNumber')
  async improvement(@CurrentUser('id') uid: string, @Param('novelId') novelId: string, @Param('chapterNumber') cn: string, @Body() body: any) {
    const data = await this.service.getImprovementPlan(uid, novelId, body?.chapterContent || '');
    return data;
  }
}
