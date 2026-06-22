import { Controller, Get, Post, Param, Body, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { AuditService } from './audit.service';

@Controller('api/v1/plot/novels/:novelId/audit')
@UseGuards(JwtAuthGuard)
export class AuditController {
  constructor(private readonly service: AuditService) {}

  @Post('run')
  async runAudit(@Param('novelId') novelId: string, @Body() body: any) {
    const data = await this.service.runAudit(novelId, body);
    return { code: 200, data };
  }

  @Get('report/:chapterNumber')
  async getReport(@Param('novelId') novelId: string, @Param('chapterNumber') cn: string) {
    const data = await this.service.getAuditReport(novelId, parseInt(cn, 10));
    return { code: 200, data };
  }

  @Post('anti-ai')
  async antiAI(@Param('novelId') novelId: string, @Body() body: any) {
    const data = await this.service.scanForAI(novelId, body);
    return { code: 200, data };
  }

  @Post('cliches')
  async cliches(@Param('novelId') novelId: string, @Body() body: any) {
    const data = await this.service.scanCliches(novelId, body);
    return { code: 200, data };
  }

  @Post('conflicts')
  async conflicts(@Param('novelId') novelId: string, @Body() body: any) {
    const data = await this.service.diagnoseConflicts(novelId, body);
    return { code: 200, data };
  }

  @Get('history')
  async history(@Param('novelId') novelId: string) {
    const data = await this.service.getAuditHistory(novelId);
    return { code: 200, data };
  }

  @Get('improvement/:chapterNumber')
  async improvement(@Param('novelId') novelId: string, @Param('chapterNumber') cn: string, @Body() body: any) {
    const data = await this.service.getImprovementPlan(novelId, body?.chapterContent || '');
    return data;
  }
}
