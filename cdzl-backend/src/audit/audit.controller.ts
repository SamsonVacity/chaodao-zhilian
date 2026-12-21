/**
 * 操作审计控制器
 *
 * 接口列表（需要 JWT 认证）：
 *   GET    /admin/audit                  — 操作日志列表（多维筛选 + 关键字）
 *   GET    /admin/audit/stats            — 统计聚合数据
 *   GET    /admin/audit/filters          — 可用筛选项（含出现次数）
 *   GET    /admin/audit/export           — 导出 CSV
 *   GET    /admin/audit/integrity        — 链式完整性校验
 *   POST   /admin/audit/purge            — 清理过期日志（需先 dryRun）
 *   GET    /admin/audit/:id              — 单条详情（含同请求关联记录）
 *
 * 权限：admin / maintainer 可看全部；普通用户只能看自己的操作记录。
 * 导出、完整性校验、清理仅限 admin。
 */
import {
  Controller,
  Get,
  Header,
  ParseUUIDPipe,
  Post,
  Query,
  Param,
  Req,
  Res,
  Body,
  ForbiddenException,
  Logger,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth, ApiResponse } from '@nestjs/swagger';
import { AuditService } from './audit.service';
import { QueryAuditDto, StatsQueryDto, PurgeAuditDto } from './dto/audit.dto';
import { auditAls } from './audit-context';

@ApiTags('操作审计')
@ApiBearerAuth()
@Controller('admin/audit')
export class AuditController {
  private readonly logger = new Logger(AuditController.name);

  constructor(private svc: AuditService) {}

  private isAdmin(req: any): boolean {
    return req.user?.role === 'admin';
  }

  private isManager(req: any): boolean {
    return req.user?.role === 'admin' || req.user?.role === 'maintainer';
  }

  /** 操作日志列表 */
  @Get()
  @ApiOperation({ summary: '操作日志列表（分页、多维筛选、关键字检索）' })
  @ApiResponse({ status: 200, description: '返回操作日志列表及分页信息' })
  async findAll(@Req() req: any, @Query() query: QueryAuditDto) {
    // 普通用户只能看自己的日志，防止越权窥探他人操作
    if (!this.isManager(req)) {
      query.userId = req.user?.id;
    }
    return this.svc.findAll(query);
  }

  @Get('workshops/:targetId')
  @Header('Cache-Control', 'private, no-store')
  @ApiOperation({ summary: '指定用户最近的工坊授权变更' })
  async workshopChanges(@Req() req: any, @Param('targetId', new ParseUUIDPipe()) targetId: string) {
    if (!this.isAdmin(req)) throw new ForbiddenException('仅平台管理员可查看工坊授权变更');
    return this.svc.workshopChanges(targetId);
  }

  /** 统计聚合 */
  @Get('stats')
  @ApiOperation({ summary: '审计统计聚合数据' })
  @ApiResponse({ status: 200, description: '返回多维度统计数据' })
  async getStats(@Req() req: any, @Query() query: StatsQueryDto) {
    if (!this.isManager(req)) {
      return this.svc.getStats({ ...query, userId: req.user?.id });
    }
    return this.svc.getStats(query);
  }

  /** 筛选项枚举 */
  @Get('filters')
  @ApiOperation({ summary: '可选筛选项（操作类型、资源类型及其出现次数）' })
  async getFilters(@Req() req: any, @Query() query: StatsQueryDto) {
    if (!this.isManager(req)) throw new ForbiddenException('无权访问');
    return this.svc.getFilterOptions(query);
  }

  /** 导出 CSV */
  @Get('export')
  @ApiOperation({ summary: '导出审计日志为 CSV' })
  async export(@Req() req: any, @Query() query: QueryAuditDto, @Res() res: any) {
    if (!this.isAdmin(req)) throw new ForbiddenException('仅管理员可导出审计日志');

    // 导出本身也是一次敏感操作，记一笔
    this.svc.log({
      userId: req.user?.id,
      action: 'export',
      resource: 'audit',
      targetName: '审计日志导出',
      details: { filters: query },
      severity: 'high',
    }).catch(() => {});

    const csv = await this.svc.exportCsv(query);
    const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="audit-log-${stamp}.csv"`);
    res.send(csv);
  }

  /** 链式完整性校验 */
  @Get('integrity')
  @ApiOperation({ summary: '校验审计日志链式完整性（发现篡改或删除）' })
  async integrity(@Req() req: any) {
    if (!this.isAdmin(req)) throw new ForbiddenException('仅管理员可校验');
    return this.svc.verifyIntegrity();
  }

  /** 清理过期日志 */
  @Post('purge')
  @ApiOperation({ summary: '清理指定日期之前的审计日志（先 dryRun 预览）' })
  async purge(@Req() req: any, @Body() body: PurgeAuditDto) {
    if (!this.isAdmin(req)) throw new ForbiddenException('仅管理员可清理');
    if (!body.dryRun) {
      this.logger.warn(`管理员 ${req.user?.username} 正在清理 ${body.beforeDate} 之前的审计日志`);
    }
    return this.svc.purge(body.beforeDate, body.dryRun !== false);
  }

  /** 单条详情 —— 必须放在所有具名路由之后，否则 stats/export 会被当成 :id */
  @Get(':id')
  @ApiOperation({ summary: '审计记录详情（含同一次请求的关联记录）' })
  async findOne(@Req() req: any, @Param('id') id: string) {
    const detail = await this.svc.findOne(id);
    if (!this.isManager(req) && detail.userId !== req.user?.id) {
      throw new ForbiddenException('无权查看他人操作记录');
    }
    return detail;
  }
}
