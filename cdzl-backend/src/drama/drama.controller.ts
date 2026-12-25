/**
 * 短剧工坊
 *
 * 两条腿：
 *  1. 进度看板（原有问题）：扫描结果透传，跨项目 × 集 × 阶段的状态矩阵
 *  2. 创作工坊（本次新增）：项目的增删改查 + AI 生产
 *
 * 数据全部落在 .88 上的 cdzl-drama sidecar（127.0.0.1:8790），
 * 这里只做鉴权（全局 JWT 守卫已覆盖）、字节搬运与审计标注。
 * **不缓存、不加工、不算状态** —— 状态判定全部在 sidecar 里，
 * 一旦后端也参与判定，「看板说的」和「门禁认的」就会慢慢分叉。
 */
import {
  Controller,
  Get,
  Header,
  HttpCode, BadGatewayException,
  Post,
  Put,
  Patch,
  Delete,
  Param,
  Body,
  Query,
  Req,
  Res,
  BadRequestException,
  Logger,
} from '@nestjs/common';
import { SkipThrottle } from '@nestjs/throttler';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import * as http from 'http';
import { Optional, UnauthorizedException, ServiceUnavailableException } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { reserveRender, bindRender, closeRender } from './render-budget';
import * as https from 'https';
import { AuditService } from '../audit/audit.service';
import { WorkshopAccess, WorkshopMinimum } from '../permissions/workshop-access.guard';
import { PermissionLevel } from '../permissions/entities/service-permission.entity';
import { DramaService } from './drama.service';
import {
  CreateDramaProjectDto,
  CreateEpisodeDto,
  DeleteDramaProjectDto,
  RunPipelineDto,
  RunStageDto,
  UpdateDramaProjectDto,
  WriteDocDto,
} from './dto/drama.dto';

@ApiTags('短剧工坊')
@ApiBearerAuth()
@Controller('drama')
@WorkshopAccess('drama')
export class DramaController {
  private readonly logger = new Logger('Drama');

  constructor(
    private readonly svc: DramaService,
    private readonly audit: AuditService,
    @Optional() private readonly renderDb?: DataSource,
  ) {}

  private renderBudget(req: Request | undefined, project: string, episode: string) {
    if (process.env.DRAMA_VIDEO_LEDGER !== 'enabled') return null;
    const owner = (req?.user as { id?: string } | undefined)?.id;
    if (!owner) throw new UnauthorizedException();
    if (!this.renderDb) throw new ServiceUnavailableException('视频额度服务不可用');
    return { manager: this.renderDb.manager, scope: { owner, project, episode } };
  }

  /** 调 sidecar 的 JSON 接口 */
  private json(path: string, opts?: any): Promise<any> {
    return this.svc.json(path, opts);
  }

  /**
   * 原始字节透传（图片 / 视频）。
   * <img>、<video> 直连这些地址，不走 axios，因此必须支持 Range（视频拖动进度条）、
   * 并把 Content-Type / Content-Length / Content-Range 原样带回。
   */
  private pipe(
    req: Request,
    res: Response,
    pathAndQuery: string,
    timeoutMs = 120000,
  ): void {
    const url = new URL(pathAndQuery, this.svc.base);
    const headers: Record<string, string> = {};
    // Range 必须透传，否则 <video> 只能从头播、不能拖
    if (typeof req.headers.range === 'string') headers.range = req.headers.range;
    if (typeof req.headers['if-none-match'] === 'string') headers['if-none-match'] = req.headers['if-none-match'] as string;
    if (typeof req.headers['if-modified-since'] === 'string') headers['if-modified-since'] = req.headers['if-modified-since'] as string;
    // sidecar 要求每个请求都带上已认证用户的工作空间身份头（外部地址如 SPTP 不加）
    try {
      Object.assign(headers, this.svc.upstreamAuthHeaders(url));
    } catch (e: any) {
      const status = typeof e?.getStatus === 'function' ? e.getStatus() : 503;
      if (!res.headersSent) {
        res.status(status).json({ code: status, message: e?.message || '短剧服务身份不可用', data: null });
      }
      return;
    }

    if (url.protocol !== 'http:' && url.protocol !== 'https:') {
      res.status(502).json({ code: 502, message: '不支持的媒体服务协议', data: null });
      return;
    }
    const transport = url.protocol === 'https:' ? https : http;
    const upstream = transport.request(
      {
        protocol: url.protocol,
        hostname: url.hostname,
        port: url.port || undefined,
        path: url.pathname + url.search,
        method: 'GET',
        headers,
      },
      (up) => {
        if (res.destroyed) {
          up.destroy();
          return;
        }
        up.once('error', () => {
          if (!res.destroyed) res.destroy();
        });
        res.status(up.statusCode || 502);
        // The upstream and browser use separate connections. Let Node frame the downstream body.
        const connectionHeaders = new Set([
          'connection', 'keep-alive', 'proxy-authenticate', 'proxy-authorization',
          'te', 'trailer', 'transfer-encoding', 'upgrade', 'proxy-connection',
          ...(up.headers.connection || '').toLowerCase().split(',').map(name => name.trim()),
        ]);
        for (const [k, v] of Object.entries(up.headers)) {
          if (v !== undefined && !connectionHeaders.has(k)) res.setHeader(k, v as string | string[]);
        }
        if (up.statusCode === 304 || up.statusCode === 204) {
          res.removeHeader('content-length');
          up.resume();
          res.end();
          return;
        }
        up.pipe(res);
      },
    );
    res.once('close', () => {
      if (!res.writableFinished) upstream.destroy();
    });
    upstream.setTimeout(timeoutMs, () => upstream.destroy());
    upstream.on('error', () => {
      if (res.destroyed || res.writableEnded) return;
      if (!res.headersSent) {
        res.status(502).json({
          code: 502,
          message: '短剧服务不可达',
          data: null,
        });
      } else {
        // Never signal a clean end of a partial, unknown-length media response.
        res.destroy();
      }
    });
    upstream.end();
  }

  private renderQuery(query: Record<string, unknown>, video: boolean): Record<string, string> {
    const fields = video ? ['projectId', 'ep', 'taskId', 'name'] : ['projectId', 'ep'];
    const params: Record<string, string> = {};
    for (const field of fields) {
      const value = query[field];
      if (typeof value !== 'string' || !value.trim() || value.length > 255) {
        throw new BadRequestException(`Invalid render parameter: ${field}`);
      }
      params[field] = value;
    }
    if (!video && query.includeJobs !== undefined) {
      if (query.includeJobs !== '1' && query.includeJobs !== '0') throw new BadRequestException('Invalid job option');
      params.includeJobs = query.includeJobs;
    }
    if (video && query.download !== undefined) {
      if (query.download !== '0' && query.download !== '1') {
        throw new BadRequestException('Invalid download mode');
      }
      params.download = query.download;
    }
    return params;
  }

  @Get('renders')
  @Header('Cache-Control', 'private, no-store')
  @ApiOperation({ summary: '当前项目分集的成片清单' })
  renders(@Query() query: Record<string, unknown>) {
    return this.json('/api/renders', { query: this.renderQuery(query, false) });
  }

  @Post('renders/submit')
  @HttpCode(202)
  @Header('Cache-Control', 'private, no-store')
  @ApiOperation({ summary: '确认提交当前分集已批准的视频工作流' })
  async submitRender(@Body() input: Record<string, unknown>, @Req() req?: Request) {
    const REQUIRED = ['confirm','ep','projectId'];
    const OPTIONAL = ['durationSeconds','spec'];
    if (!input || typeof input !== 'object' || Array.isArray(input) ||
        Object.keys(input).some(key => !REQUIRED.includes(key) && !OPTIONAL.includes(key)) ||
        !REQUIRED.every(key => key in input) || input.confirm !== true ||
        typeof input.projectId !== 'string' || !input.projectId.trim() || input.projectId.length > 160 ||
        typeof input.ep !== 'string' || !/^EP[0-9A-Za-z_-]{1,64}$/.test(input.ep)) {
      throw new BadRequestException('请明确确认项目和分集后再提交');
    }
    // 计量字段：拿不到或不合法就记 null，不因为客户端传了怪东西让提交失败
    const spec = typeof input.spec === 'string' && /^[0-9A-Za-z:.\- x]{1,64}$/.test(input.spec.trim())
      ? input.spec.trim() : null;
    const durationSeconds = Number.isInteger(input.durationSeconds) &&
      Number(input.durationSeconds) > 0 && Number(input.durationSeconds) <= 86400
      ? Number(input.durationSeconds) : null;
    const budget = this.renderBudget(req, input.projectId, input.ep);
    const operation = budget
      ? await reserveRender(budget.manager, { ...budget.scope, spec, durationSeconds })
      : null;
    const result = await this.json('/api/renders/submit', {
      method: 'POST', timeoutMs: 35000,
      body: { projectId: input.projectId, ep: input.ep, confirm: true },
    });
    if (typeof result?.taskId !== 'string' || !/^[a-f0-9]{12}4[a-f0-9]{3}[89ab][a-f0-9]{15}$/.test(result.taskId) ||
        !['acknowledged', 'unconfirmed'].includes(result.state)) {
      throw new BadGatewayException('无法确认提交状态，请核对任务后再操作');
    }
    if (budget && operation) await bindRender(budget.manager, budget.scope, operation, result.taskId, result.state);
    return { taskId: result.taskId, state: result.state };
  }

  @Post('renders/reconcile')
  @Header('Cache-Control', 'private, no-store')
  @ApiOperation({ summary: '核对本人已提交任务的结果，不重新生成' })
  async reconcileRender(@Body() input: Record<string, unknown>, @Req() req?: Request) {
    const fields = ['projectId', 'ep', 'taskId'];
    if (!input || typeof input !== 'object' || Array.isArray(input) ||
        Object.keys(input).length !== fields.length || fields.some(field => {
          const value = input[field];
          return !Object.prototype.hasOwnProperty.call(input, field) ||
            typeof value !== 'string' || !value.trim() || value.length > 255;
        })) throw new BadRequestException('Invalid render task');
    const { projectId, ep, taskId } = input;
    const budget = this.renderBudget(req, String(projectId), String(ep));
    const result = await this.json('/api/renders/reconcile', { method: 'POST', body: { projectId, ep, taskId }, timeoutMs: 35000 });
    if (budget && Array.isArray(result?.items)) {
      if (result.state === 'registered' && result.items.length > 0) {
        // An inconsistent response cannot establish completion of this particular task.
        if (result.items.some((item: unknown) => !item || typeof item !== 'object' ||
            !('taskId' in item) || item.taskId !== taskId ||
            !('name' in item) || typeof item.name !== 'string' || !item.name.trim() ||
            item.name.length > 255)) {
          throw new BadGatewayException('成片与当前任务不匹配，请重新核对');
        }
        await closeRender(budget.manager, budget.scope, String(taskId), 'settled');
      } else if (result.state === 'failed' && result.items.length === 0) {
        await closeRender(budget.manager, budget.scope, String(taskId), 'released');
      }
    }
    return result;
  }

  @Get('renders/video')
  @ApiOperation({ summary: '按任务预览或下载本人成片' })
  renderVideo(@Req() req: Request, @Res() res: Response, @Query() query: Record<string, unknown>): void {
    const params = new URLSearchParams(this.renderQuery(query, true));
    this.pipe(req, res, `/api/renders/video?${params}`, 180000);
  }

  // ================= 制作成果（SPTP 媒体目录服务，只读） =================
  // 台式机 D:\SPTP 的 sptp_server.py（8791）。看板页面可能经 SSO/域名走 HTTPS，
  // 页面里直接引用 http://192.168.31.188:8791 会被浏览器按混合内容拦掉，
  // 所以走后端同源转发；文件始终留在台式机，这里只做流式搬运（Range 原样透传）。

  @Get(['sptp', 'sptp/*path'])
  @SkipThrottle()
  @ApiOperation({ summary: '制作成果：SPTP 目录服务同源代理（索引 / 图片 / 视频 / 文档）' })
  sptp(@Req() req: Request, @Res() res: Response): void {
    // Express 5 的通配参数把多段路径用逗号拼接（不能用），改从 originalUrl 截取：
    // 挂载点 = req.baseUrl（如 /api/v1/drama）+ '/sptp'，剩余部分保持百分号编码。
    // Public：img/video 标签带不了 Authorization 头，且底层 sptp_server(8791)
    // 本身就是局域网无鉴权服务，代理层再设卡只会造成 401，不增加任何防护。
    const mount = `${req.baseUrl}/sptp`;
    const at = req.originalUrl.indexOf(mount);
    const rest = at >= 0 ? req.originalUrl.slice(at + mount.length) : '/';
    this.pipe(req, res, `http://192.168.31.188:8791${rest || '/'}`);
  }

  // ================= 进度看板（只读） =================
  // 注意顺序：`scan/video` 必须排在 `scan/:id` 之前，否则 "video" 会被当成项目 id

  @Get('scan/video')
  @SkipThrottle()
  @ApiOperation({ summary: '成片视频（代理 .188 ComfyUI 产物，支持 Range）' })
  video(
    @Req() req: Request,
    @Res() res: Response,
    @Query('ep') ep?: string,
    @Query('name') name?: string,
  ): void {
    this.pipe(
      req,
      res,
      `/api/scan/video?ep=${encodeURIComponent(ep || '')}&name=${encodeURIComponent(name || '')}`,
      180000,
    );
  }

  @Get('scan')
  @SkipThrottle()
  @ApiOperation({ summary: '全量扫描：项目 × 集 × 阶段五态矩阵' })
  scan(): Promise<any> {
    // 大项目要读全部文档，给足 30 秒
    return this.json('/api/scan', { timeoutMs: 30000 });
  }

  @Get('scan/:id')
  @SkipThrottle()
  @ApiOperation({ summary: '单个项目的扫描结果' })
  project(@Param('id') id: string): Promise<any> {
    return this.json(`/api/scan/${encodeURIComponent(id)}`, { timeoutMs: 30000 });
  }

  @Get('scan/:id/files')
  @SkipThrottle()
  @ApiOperation({ summary: '项目文件清单' })
  files(@Param('id') id: string): Promise<any> {
    return this.json(`/api/scan/${encodeURIComponent(id)}/files`, { timeoutMs: 30000 });
  }

  @Get('scan/:id/source')
  @SkipThrottle()
  @ApiOperation({ summary: '原著章节目录（逐章清单，全量扫描里只带汇总数字）' })
  source(@Param('id') id: string): Promise<any> {
    return this.json(`/api/scan/${encodeURIComponent(id)}/source`, { timeoutMs: 30000 });
  }

  @Get('scan/:id/chapter/:seq')
  @SkipThrottle()
  @ApiOperation({ summary: '原著某一章的提取正文' })
  chapter(@Param('id') id: string, @Param('seq') seq: string): Promise<any> {
    const n = String(seq || '');
    if (!/^[0-9]{1,7}$/.test(n)) {
      throw new BadRequestException('章号必须是数字');
    }
    return this.json(`/api/scan/${encodeURIComponent(id)}/chapter/${n}`, { timeoutMs: 30000 });
  }

  @Get('scan/:id/original/:seq')
  @SkipThrottle()
  @ApiOperation({ summary: '原著某一章的原文（小说本身，不是拆解提取）' })
  original(@Param('id') id: string, @Param('seq') seq: string): Promise<any> {
    const n = String(seq || '');
    if (!/^[0-9]{1,7}$/.test(n)) {
      throw new BadRequestException('章号必须是数字');
    }
    return this.json(`/api/scan/${encodeURIComponent(id)}/original/${n}`, { timeoutMs: 30000 });
  }

  @Get('scan/:id/file')
  @SkipThrottle()
  @ApiOperation({ summary: '项目内文件直链（图片 / 缩略图 / 文本）' })
  file(
    @Req() req: Request,
    @Res() res: Response,
    @Param('id') id: string,
    @Query('rel') rel?: string,
    @Query('thumb') thumb?: string,
  ): void {
    const thumbQ = thumb ? `&thumb=${encodeURIComponent(thumb)}` : '';
    this.pipe(
      req,
      res,
      `/api/scan/${encodeURIComponent(id)}/file?rel=${encodeURIComponent(rel || '')}${thumbQ}`,
    );
  }

  @Post('scan/:id/recheck')
  @SkipThrottle()
  @ApiOperation({ summary: '跑一次官方门禁复核（只回结果，不落盘）' })
  recheck(@Param('id') id: string, @Query('ep') ep?: string): Promise<any> {
    return this.json(
      `/api/scan/${encodeURIComponent(id)}/recheck?ep=${encodeURIComponent(ep || '')}`,
      { method: 'POST', body: {}, timeoutMs: 120000 },
    );
  }

  // ================= 工坊元信息 =================

  @Get('plotpilot/novels')
  @ApiOperation({ summary: 'PlotPilot 里写好的小说清单（原著导入入口）' })
  plotPilotNovels(@Query('force') force?: string): Promise<any> {
    const refresh = force === '1' || force === 'true' ? '1' : '0';
    return this.json(`/api/plotpilot/novels?force=${refresh}`, { timeoutMs: 120000 });
  }

  // ================= 原著导入 =================
  // 两种入口落到 sidecar 都是「输入/ 下的原著文件 + 项目开发/source-analysis/_index.json」，
  // 看板照常从这两处扫描，不另存一份状态。

  @Post('projects/:id/source/import-plotpilot')
  @ApiOperation({ summary: '从 PlotPilot 导入一本小说（已有同一本时同步最新章节；换书需 confirm=true）' })
  async importPlotPilot(@Param('id') id: string, @Body() body: any): Promise<any> {
    const result = await this.json(`/api/projects/${encodeURIComponent(id)}/source/import-plotpilot`, {
      method: 'POST',
      body: { novel_id: body?.novel_id, confirm: body?.confirm === true },
      timeoutMs: 180000,
    });
    await this.audit
      .log({
        action: 'create',
        resource: 'drama_source',
        resourceId: id,
        targetName: result?.source_name,
        details: {
          kind: 'plotpilot',
          novel_id: body?.novel_id,
          chapter_count: result?.chapter_count,
          added: result?.added,
          replaced: result?.replaced,
        },
      })
      .catch(() => {});
    return result;
  }

  // 分片上传：后端请求体有 100KB 上限，整本几百万字的小说只能由前端切片逐片转发，
  // 最后一片（last=true）到达时 sidecar 才落盘并建索引。
  // 路由跳过限流：限流是每分钟 100 次，一本长篇要传一百多片，不跳过会在半路被 429 掐断；
  // 审计只记最后一片（见 audit-rules.shouldAudit），中间的分片不落库。
  @Post('projects/:id/source/upload')
  @SkipThrottle()
  @ApiOperation({ summary: '导入外部小说（分片上传；最后一片带 last=true 时落盘建索引，换书需 confirm=true）' })
  async uploadSource(@Param('id') id: string, @Body() body: any): Promise<any> {
    const result = await this.json(`/api/projects/${encodeURIComponent(id)}/source/upload`, {
      method: 'POST',
      body: {
        upload_id: body?.upload_id,
        name: body?.name,
        seq: body?.seq,
        text: body?.text,
        last: body?.last === true,
        confirm: body?.confirm === true,
      },
      timeoutMs: 60000,
    });
    if (result?.ok && result?.chapter_count) {
      await this.audit
        .log({
          action: 'create',
          resource: 'drama_source',
          resourceId: id,
          targetName: result?.source_name,
          details: {
            kind: 'upload',
            source_chars: result?.source_chars,
            chapter_count: result?.chapter_count,
            replaced: result?.replaced,
          },
        })
        .catch(() => {});
    }
    return result;
  }

  // ================= 逐章拆解 =================
  // 拆解在 sidecar 的后台线程里一章一章做：开始接口立即返回，页面轮询状态。
  // 这里只透传，不持有任务状态 —— 状态只有 sidecar 一份，避免两边各说各话。

  @Get('scan/:id/source/extract')
  @SkipThrottle()
  @ApiOperation({ summary: '逐章拆解的进度（最近一轮跑到哪、全书还剩多少）' })
  sourceExtractStatus(@Param('id') id: string): Promise<any> {
    return this.json(`/api/scan/${encodeURIComponent(id)}/source/extract`, { timeoutMs: 30000 });
  }

  @Get('scan/:id/source/binding')
  @SkipThrottle()
  @ApiOperation({ summary: '项目当前原著在 PlotPilot 里的写作进度与新增章节数' })
  sourceBinding(@Param('id') id: string): Promise<any> {
    return this.json(`/api/scan/${encodeURIComponent(id)}/source/binding`, { timeoutMs: 120000 });
  }

  @Post('projects/:id/source/extract')
  @ApiOperation({ summary: '开始逐章拆解（from/to/count 选范围；overwrite=true 重拆已有的章）' })
  async startSourceExtract(@Param('id') id: string, @Body() body: any, @Req() req: Request): Promise<any> {
    const result = await this.json(`/api/projects/${encodeURIComponent(id)}/source/extract`, {
      method: 'POST',
      body: {
        from: body?.from,
        to: body?.to,
        count: body?.count,
        overwrite: body?.overwrite === true,
        // 拆解是后台长任务：把发起人带给 sidecar，任务到终态时它据此给发起人发通知
        user_id: (req as any).user?.id || null,
      },
      timeoutMs: 60000,
    });
    await this.audit
      .log({
        action: 'create',
        resource: 'drama_extract',
        resourceId: id,
        targetName: result?.source?.current != null ? `ch-${result.source.current}` : undefined,
        details: {
          from: result?.from,
          to: result?.to,
          total: result?.total,
          overwrite: result?.overwrite,
          model: result?.model,
        },
      })
      .catch(() => {});
    return result;
  }

  @Post('projects/:id/source/extract/stop')
  @ApiOperation({ summary: '停止逐章拆解（正在生成的那一章不落盘）' })
  stopSourceExtract(@Param('id') id: string): Promise<any> {
    return this.json(`/api/projects/${encodeURIComponent(id)}/source/extract/stop`, {
      method: 'POST',
      timeoutMs: 30000,
    });
  }

  // ================= 全书汇总（书级 S1 + S3–S5，map-reduce 后台任务） =================

  @Get('scan/:id/source/book')
  @SkipThrottle()
  @ApiOperation({ summary: '全书汇总的进度与产物（分段局部摘要 → 四份文档 + 分集候选）' })
  sourceBookStatus(@Param('id') id: string): Promise<any> {
    return this.json(`/api/scan/${encodeURIComponent(id)}/source/book`, { timeoutMs: 30000 });
  }

  @Post('projects/:id/source/book')
  @ApiOperation({ summary: '开始全书汇总（from/to/chunk 选范围；overwrite=true 忽略已缓存分段）' })
  async startSourceBook(@Param('id') id: string, @Body() body: any): Promise<any> {
    const result = await this.json(`/api/projects/${encodeURIComponent(id)}/source/book`, {
      method: 'POST',
      body: {
        from: body?.from,
        to: body?.to,
        chunk: body?.chunk,
        overwrite: body?.overwrite === true,
      },
      timeoutMs: 60000,
    });
    await this.audit
      .log({
        action: 'create',
        resource: 'drama_book',
        resourceId: id,
        details: {
          from: result?.from,
          to: result?.to,
          chunk: result?.chunk,
          overwrite: result?.overwrite,
          total_chunks: result?.total_chunks,
          model: result?.model,
        },
      })
      .catch(() => {});
    return result;
  }

  @Post('projects/:id/source/book/stop')
  @ApiOperation({ summary: '停止全书汇总（已完成的局部摘要与文档保留）' })
  stopSourceBook(@Param('id') id: string): Promise<any> {
    return this.json(`/api/projects/${encodeURIComponent(id)}/source/book/stop`, {
      method: 'POST',
      timeoutMs: 30000,
    });
  }

  // ================= 分集地图（集 ↔ 原著章节区间） =================

  @Post('projects/:id/episode-map/range')
  @ApiOperation({ summary: '修改某一集的原著章节区间（已过门禁的锁定集需 unlock=true）' })
  updateEpisodeMapRange(@Param('id') id: string, @Body() body: any): Promise<any> {
    return this.json(`/api/projects/${encodeURIComponent(id)}/episode-map/range`, {
      method: 'POST',
      body: {
        episode_id: body?.episode_id,
        chapter_range: body?.chapter_range,
        unlock: body?.unlock === true,
      },
      timeoutMs: 30000,
    });
  }

  @Post('projects/:id/episode-map/unlock')
  @ApiOperation({ summary: '解锁已过门禁集的区间锁定（允许重跑故事开发重新切分）' })
  unlockEpisodeMap(@Param('id') id: string, @Body() body: any): Promise<any> {
    return this.json(`/api/projects/${encodeURIComponent(id)}/episode-map/unlock`, {
      method: 'POST',
      body: {
        episode_id: body?.episode_id,
        all: body?.all === true,
      },
      timeoutMs: 30000,
    });
  }

  @Get('health')
  @ApiOperation({ summary: '短剧服务健康状态（含模型接入情况）' })
  health(): Promise<any> {
    return this.json('/api/health', { timeoutMs: 10000 });
  }

  @Get('stages')
  @ApiOperation({ summary: '创作阶段定义（8 个阶段与依赖关系）' })
  async stages(): Promise<any> {
    const r: any = await this.json('/api/scan', { timeoutMs: 30000 });
    return { stages: r?.stages || [], root: r?.root };
  }

  @Get('skills')
  @ApiOperation({ summary: '可用技能清单（AI 生产能力的来源）' })
  skills(): Promise<any> {
    return this.json('/api/skills', { timeoutMs: 10000 });
  }

  @Get('trash')
  @ApiOperation({ summary: '回收站：删掉的项目 / 分集 / 文档都在这，可恢复或彻底删除' })
  trash(): Promise<any> {
    return this.json('/api/trash', { timeoutMs: 10000 });
  }

  @Post('trash/empty')
  @ApiOperation({ summary: '清空回收站（永久删除当前账号回收站全部内容）' })
  async emptyTrash(@Body() body: { confirm?: boolean }): Promise<any> {
    const result = await this.json('/api/trash/empty', {
      method: 'POST',
      body: { confirm: body?.confirm === true },
      timeoutMs: 120000,
    });
    await this.audit
      .log({
        action: 'delete',
        resource: 'drama_trash',
        details: { empty_all: true, purged: result?.purged, bytes: result?.bytes },
      })
      .catch(() => {});
    return result;
  }

  @Post('trash/:name/restore')
  @ApiOperation({ summary: '从回收站恢复项目 / 分集 / 文档（overwrite=true 时旧文件移入回收站备份）' })
  async restoreTrash(
    @Param('name') name: string,
    @Body() body: { overwrite?: boolean },
  ): Promise<any> {
    const result = await this.json(
      `/api/trash/${encodeURIComponent(name)}/restore`,
      {
        method: 'POST',
        body: { overwrite: body?.overwrite === true },
        timeoutMs: 60000,
      },
    );
    await this.audit
      .log({
        action: 'restore',
        resource: 'drama_trash',
        resourceId: name,
        details: { kind: result?.kind, pid: result?.pid, overwrite: body?.overwrite === true },
      })
      .catch(() => {});
    return result;
  }

  @Delete('trash/:name')
  @ApiOperation({ summary: '彻底删除回收站里的单项（永久删除，不可恢复）' })
  async purgeTrash(
    @Param('name') name: string,
    @Body() body: { confirm?: boolean },
  ): Promise<any> {
    const result = await this.json(`/api/trash/${encodeURIComponent(name)}`, {
      method: 'DELETE',
      body: { confirm: body?.confirm === true },
      timeoutMs: 120000,
    });
    await this.audit
      .log({
        action: 'delete',
        resource: 'drama_trash',
        resourceId: name,
        details: { permanent: true, bytes: result?.bytes },
      })
      .catch(() => {});
    return result;
  }

  // ================= 模型配置 =================
  // 工坊右侧「外部 API」面板用：看一眼现在接的是谁、通不通，
  // 要换就去后台模型管理（令牌授权），这里不提供改配置的入口。

  @Get('llm/config')
  @SkipThrottle()
  @ApiOperation({ summary: '当前生效的模型配置（不含密钥明文）' })
  llmConfig(): Promise<any> {
    return this.json('/api/llm/config', { timeoutMs: 10000 });
  }

  @Get('llm/probe')
  @WorkshopMinimum(PermissionLevel.WRITE)
  @SkipThrottle()
  @ApiOperation({ summary: '模型真实探活：对目标模型发最小推理请求验证可用' })
  llmProbe(@Query('model') model?: string): Promise<any> {
    // 真发一次最小推理请求：本地模型冷启动可能需数十秒，超时给到 60s
    return this.json('/api/llm/probe', {
      timeoutMs: 60000,
      query: model ? { model } : {},
    });
  }

  @Get('llm/image-probe')
  @WorkshopMinimum(PermissionLevel.WRITE)
  @SkipThrottle()
  @ApiOperation({ summary: '图片模型渠道自检（查 /models，不出图不扣费）' })
  imageProbe(): Promise<any> {
    return this.json('/api/llm/image-probe', { timeoutMs: 20000 });
  }

  @Post('llm/image-test')
  @WorkshopMinimum(PermissionLevel.WRITE)
  @SkipThrottle()
  @ApiOperation({ summary: '测试生成 1 张图验证图片渠道（纯内存预览，不进项目图库）' })
  async imageTest(@Body() body: any): Promise<any> {
    const result = await this.json('/api/llm/image-test', {
      method: 'POST',
      body: body || {},
      timeoutMs: 180000,
    });
    await this.audit
      .log({
        action: 'ai_generate',
        resource: 'drama_image',
        resourceId: 'channel-test',
        details: { kind: 'image_test' },
      })
      .catch(() => {});
    return result;
  }

  @Put('llm/stages')
  @SkipThrottle()
  @ApiOperation({
    summary: '保存阶段级模型/输出上限覆盖，以及图片模型与尺寸（运行时生效并落盘）',
  })
  async saveLlmStages(@Body() body: any): Promise<any> {
    const result = await this.json('/api/llm/stages', {
      method: 'PUT',
      body: body || {},
      timeoutMs: 20000,
    });
    await this.audit
      .log({
        action: 'update',
        resource: 'drama_llm',
        resourceId: 'stages',
        after: {
          stage_models: body?.stage_models,
          stage_max_tokens: body?.stage_max_tokens,
          image_model: body?.image_model,
          image_size: body?.image_size,
          image_base_url: body?.image_base_url,
          cloud_allow: body?.cloud_allow,
          cloud_mode: body?.cloud_mode,
          cloud_model: body?.cloud_model,
        },
      })
      .catch(() => {});
    return result;
  }

  @Post('llm/route-presets')
  @SkipThrottle()
  @ApiOperation({ summary: '本地优先/质量优先模型路由预设：预览或确认套用（整表替换阶段模型覆盖）' })
  async routePreset(@Body() body: any): Promise<any> {
    const result = await this.json('/api/llm/route-presets', {
      method: 'POST',
      body: body || {},
      timeoutMs: 30000,
    });
    if (body?.apply === true) {
      await this.audit
        .log({
          action: 'update',
          resource: 'drama_llm',
          resourceId: 'route_preset',
          after: { preset: body?.preset, core_mode: body?.core_mode },
        })
        .catch(() => {});
    }
    return result;
  }

  // ================= 项目增删改查 =================

  @Get('projects')
  @ApiOperation({ summary: '项目列表' })
  list(): Promise<any> {
    return this.json('/api/projects', { timeoutMs: 15000 });
  }

  @Post('projects')
  @ApiOperation({ summary: '新建项目（自动建 EP001）' })
  async create(@Body() dto: CreateDramaProjectDto): Promise<any> {
    const result = await this.json('/api/projects', {
      method: 'POST',
      body: { title: dto.title, brief: dto.brief || {} },
      timeoutMs: 60000,
    });
    await this.audit
      .log({
        action: 'create',
        resource: 'drama_project',
        resourceId: result?.id,
        targetName: dto.title,
        details: { title: dto.title, brief: dto.brief || {} },
      })
      .catch(() => {});
    return result;
  }

  @Get('projects/:id')
  @ApiOperation({ summary: '项目详情（含分集与各阶段状态）' })
  detail(@Param('id') id: string, @Query('ep') ep?: string): Promise<any> {
    return this.json(`/api/projects/${encodeURIComponent(id)}`, {
      query: { ep },
      timeoutMs: 30000,
    });
  }

  @Patch('projects/:id')
  @ApiOperation({ summary: '改项目元信息（剧名 / 简报）' })
  async update(
    @Param('id') id: string,
    @Body() dto: UpdateDramaProjectDto,
    @Query('ep') ep?: string,
  ): Promise<any> {
    const before: any = await this.json(`/api/projects/${encodeURIComponent(id)}`, {
      query: { ep },
      timeoutMs: 30000,
    }).catch(() => null);
    const result = await this.json(`/api/projects/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: { title: dto.title, brief: dto.brief },
      timeoutMs: 30000,
    });
    await this.audit
      .log({
        action: 'update',
        resource: 'drama_project',
        resourceId: id,
        targetName: dto.title || before?.title,
        before: before ? { title: before.title, brief: before.brief } : null,
        after: { title: dto.title, brief: dto.brief },
        details: { title: dto.title, brief: dto.brief },
      })
      .catch(() => {});
    return result;
  }

  @Delete('projects/:id')
  @ApiOperation({ summary: '删除项目（软删除，进回收站可恢复）' })
  async remove(@Param('id') id: string, @Body() dto: DeleteDramaProjectDto): Promise<any> {
    const result = await this.json(`/api/projects/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      body: { confirm: dto?.confirm === true },
      timeoutMs: 60000,
    });
    await this.audit
      .log({
        action: 'delete',
        resource: 'drama_project',
        resourceId: id,
        details: { trash: result?.trash },
      })
      .catch(() => {});
    return result;
  }

  // ================= 分集增删 =================

  @Get('projects/:id/episodes')
  @ApiOperation({ summary: '分集列表' })
  async episodes(@Param('id') id: string): Promise<any> {
    const r: any = await this.json(`/api/projects/${encodeURIComponent(id)}`, {
      timeoutMs: 30000,
    });
    return {
      id,
      episodes: r?.episodes || [],
      current: r?.episode,
      states: r?.states || {},
    };
  }

  @Post('projects/:id/episodes')
  @ApiOperation({ summary: '新建分集（自动铺好阶段骨架）' })
  async addEpisode(@Param('id') id: string, @Body() dto: CreateEpisodeDto): Promise<any> {
    const result = await this.json(`/api/projects/${encodeURIComponent(id)}/episodes`, {
      method: 'POST',
      body: { episode: dto.episode, title: dto.title },
      timeoutMs: 60000,
    });
    await this.audit
      .log({
        action: 'create',
        resource: 'drama_episode',
        resourceId: `${id}/${dto.episode}`,
        targetName: dto.episode,
        details: { episode: dto.episode, title: dto.title },
      })
      .catch(() => {});
    return result;
  }

  @Delete('projects/:id/episodes/:ep')
  @ApiOperation({ summary: '删除分集（软删除，进回收站可恢复）' })
  async removeEpisode(@Param('id') id: string, @Param('ep') ep: string): Promise<any> {
    const result = await this.json(
      `/api/projects/${encodeURIComponent(id)}/episodes/${encodeURIComponent(ep)}`,
      { method: 'DELETE', timeoutMs: 60000 },
    );
    await this.audit
      .log({
        action: 'delete',
        resource: 'drama_episode',
        resourceId: `${id}/${ep}`,
        targetName: ep,
        details: { trash: result?.trash, files: result?.files, bytes: result?.bytes },
      })
      .catch(() => {});
    return result;
  }

  // ================= 文档增删改查 =================

  @Get('projects/:id/doc/:stage')
  @ApiOperation({ summary: '读取某集某阶段的文档正文' })
  doc(
    @Param('id') id: string,
    @Param('stage') stage: string,
    @Query('ep') ep?: string,
  ): Promise<any> {
    return this.json(
      `/api/projects/${encodeURIComponent(id)}/doc/${encodeURIComponent(stage)}?ep=${encodeURIComponent(ep || '')}`,
      { timeoutMs: 30000 },
    );
  }

  @Put('projects/:id/doc/:stage')
  @ApiOperation({ summary: '保存某集某阶段的文档正文（人工编辑）' })
  async writeDoc(
    @Param('id') id: string,
    @Param('stage') stage: string,
    @Body() dto: WriteDocDto,
    @Query('ep') ep?: string,
  ): Promise<any> {
    const before: any = await this.json(
      `/api/projects/${encodeURIComponent(id)}/doc/${encodeURIComponent(stage)}?ep=${encodeURIComponent(ep || '')}`,
      { timeoutMs: 30000 },
    ).catch(() => null);
    const result = await this.json(
      `/api/projects/${encodeURIComponent(id)}/doc/${encodeURIComponent(stage)}?ep=${encodeURIComponent(ep || '')}`,
      { method: 'PUT', body: { text: dto.text ?? '' }, timeoutMs: 30000 },
    );
    await this.audit
      .log({
        action: 'update',
        resource: 'drama_doc',
        resourceId: `${id}/${ep || ''}/${stage}`,
        before: before ? { chars: before.text?.length || 0 } : null,
        after: { chars: (dto.text || '').length },
        details: { stage, episode: ep, chars: (dto.text || '').length },
      })
      .catch(() => {});
    return result;
  }

  @Delete('projects/:id/doc/:stage')
  @ApiOperation({ summary: '删除某集某阶段的文档（软删除，进回收站可恢复）' })
  async removeDoc(
    @Param('id') id: string,
    @Param('stage') stage: string,
    @Query('ep') ep?: string,
  ): Promise<any> {
    const result = await this.json(
      `/api/projects/${encodeURIComponent(id)}/doc/${encodeURIComponent(stage)}?ep=${encodeURIComponent(ep || '')}`,
      { method: 'DELETE', timeoutMs: 30000 },
    );
    await this.audit
      .log({
        action: 'delete',
        resource: 'drama_doc',
        resourceId: `${id}/${ep || ''}/${stage}`,
        details: { stage, episode: ep, trash: result?.trash },
      })
      .catch(() => {});
    return result;
  }

  // ================= 文档版本历史 =================
  // 每次覆盖文档前 sidecar 自动快照旧版（.cdzl-history/<EP>/<stage>/<时间>.md）；
  // 这里只做搬运：列版本、读某版、恢复某版（恢复前当前内容也会被快照）。

  @Get('projects/:id/doc/:stage/versions')
  @SkipThrottle()
  @ApiOperation({ summary: '某集某阶段的历史版本清单' })
  docVersions(
    @Param('id') id: string,
    @Param('stage') stage: string,
    @Query('ep') ep?: string,
  ): Promise<any> {
    return this.json(
      `/api/projects/${encodeURIComponent(id)}/doc/${encodeURIComponent(stage)}/versions` +
        `?ep=${encodeURIComponent(ep || '')}`,
      { timeoutMs: 15000 },
    );
  }

  @Get('projects/:id/doc/:stage/versions/:vid')
  @SkipThrottle()
  @ApiOperation({ summary: '读取某一历史版本的正文' })
  docVersion(
    @Param('id') id: string,
    @Param('stage') stage: string,
    @Param('vid') vid: string,
    @Query('ep') ep?: string,
  ): Promise<any> {
    return this.json(
      `/api/projects/${encodeURIComponent(id)}/doc/${encodeURIComponent(stage)}/versions/` +
        `${encodeURIComponent(vid)}?ep=${encodeURIComponent(ep || '')}`,
      { timeoutMs: 15000 },
    );
  }

  @Post('projects/:id/doc/:stage/versions/:vid/restore')
  @SkipThrottle()
  @ApiOperation({ summary: '恢复某一历史版本（恢复前会再快照当前内容）' })
  async restoreDocVersion(
    @Param('id') id: string,
    @Param('stage') stage: string,
    @Param('vid') vid: string,
    @Query('ep') ep?: string,
  ): Promise<any> {
    const result = await this.json(
      `/api/projects/${encodeURIComponent(id)}/doc/${encodeURIComponent(stage)}/versions/` +
        `${encodeURIComponent(vid)}/restore?ep=${encodeURIComponent(ep || '')}`,
      { method: 'POST', body: {}, timeoutMs: 30000 },
    );
    await this.audit
      .log({
        action: 'update',
        resource: 'drama_doc',
        resourceId: `${id}/${ep || ''}/${stage}`,
        details: { restore_version: vid },
      })
      .catch(() => {});
    return result;
  }

  // ================= 阶段配图（3 张候选 → 确认保存） =================

  @Get('projects/:id/images')
  @SkipThrottle()
  @ApiOperation({ summary: '本集已确认保存的配图图库（制作成果/images）' })
  savedImages(@Param('id') id: string, @Query('ep') ep?: string): Promise<any> {
    return this.json(
      `/api/projects/${encodeURIComponent(id)}/images?ep=${encodeURIComponent(ep || '')}`,
      { timeoutMs: 15000 },
    );
  }

  @Get('projects/:id/images/prompts')
  @SkipThrottle()
  @ApiOperation({ summary: '从阶段文档解析可出图条目（图片提示词 / 分镜首尾帧）' })
  imagePrompts(
    @Param('id') id: string,
    @Query('stage') stage?: string,
    @Query('ep') ep?: string,
  ): Promise<any> {
    return this.json(
      `/api/projects/${encodeURIComponent(id)}/images/prompts` +
        `?stage=${encodeURIComponent(stage || '')}&ep=${encodeURIComponent(ep || '')}`,
      { timeoutMs: 15000 },
    );
  }

  @Post('projects/:id/images/generate')
  @SkipThrottle()
  @ApiOperation({ summary: '生成 3 张候选图（对比确认前不落正式目录）' })
  generateImages(
    @Param('id') id: string,
    @Body() body: any,
    @Query('ep') ep?: string,
  ): Promise<any> {
    return this.json(
      `/api/projects/${encodeURIComponent(id)}/images/generate?ep=${encodeURIComponent(ep || '')}`,
      { method: 'POST', body: body || {}, timeoutMs: 600000 },
    );
  }

  @Post('projects/:id/images/generate-async')
  @SkipThrottle()
  @ApiOperation({ summary: '异步启动候选图生成：立即返回任务回执，前端轮询状态' })
  async generateImagesAsync(
    @Param('id') id: string,
    @Body() body: any,
    @Query('ep') ep?: string,
  ): Promise<any> {
    const result = await this.json(
      `/api/projects/${encodeURIComponent(id)}/images/generate-async?ep=${encodeURIComponent(ep || '')}`,
      { method: 'POST', body: body || {}, timeoutMs: 15000 },
    );
    await this.audit
      .log({
        action: 'create',
        resource: 'drama_image',
        resourceId: `${id}/${ep || ''}`,
        details: { kind: 'async_generate', count: body?.count || 1, entry_id: body?.entry_id || '' },
      })
      .catch(() => {});
    return result;
  }

  @Get('projects/:id/images/gen-task')
  @SkipThrottle()
  @ApiOperation({ summary: '查询最近一次异步出图任务状态（含完成后的候选列表）' })
  imageGenTask(@Param('id') id: string, @Query('ep') ep?: string): Promise<any> {
    return this.json(
      `/api/projects/${encodeURIComponent(id)}/images/gen-task?ep=${encodeURIComponent(ep || '')}`,
      { timeoutMs: 10000 },
    );
  }

  @Get('projects/:id/images/candidates')
  @SkipThrottle()
  @ApiOperation({ summary: '最近几批候选图（含尚未确认保存的，用于找回与恢复）' })
  imageRecentCandidates(
    @Param('id') id: string,
    @Query('ep') ep?: string,
    @Query('limit') limit?: string,
  ): Promise<any> {
    return this.json(
      `/api/projects/${encodeURIComponent(id)}/images/candidates?ep=${encodeURIComponent(ep || '')}&limit=${encodeURIComponent(limit || '6')}`,
      { timeoutMs: 10000 },
    );
  }

  @Post('projects/:id/images/confirm')
  @SkipThrottle()
  @ApiOperation({ summary: '确认保存选中的候选图到 制作成果/images' })
  async confirmImage(
    @Param('id') id: string,
    @Body() body: any,
    @Query('ep') ep?: string,
  ): Promise<any> {
    const result = await this.json(
      `/api/projects/${encodeURIComponent(id)}/images/confirm?ep=${encodeURIComponent(ep || '')}`,
      { method: 'POST', body: body || {}, timeoutMs: 60000 },
    );
    await this.audit
      .log({
        action: 'create',
        resource: 'drama_image',
        resourceId: `${id}/${ep || ''}`,
        details: { entry_id: body?.entry_id, gen_id: body?.gen_id, index: body?.index },
      })
      .catch(() => {});
    return result;
  }

  @Post('projects/:id/images/bind')
  @SkipThrottle()
  @ApiOperation({ summary: '把图库中已保存的图绑定/解绑到 IMG-* 或 SHOT-* 条目' })
  async bindImage(
    @Param('id') id: string,
    @Body() body: any,
    @Query('ep') ep?: string,
  ): Promise<any> {
    const result = await this.json(
      `/api/projects/${encodeURIComponent(id)}/images/bind?ep=${encodeURIComponent(ep || '')}`,
      { method: 'POST', body: body || {}, timeoutMs: 20000 },
    );
    await this.audit
      .log({
        action: 'update',
        resource: 'drama_image',
        resourceId: `${id}/${ep || ''}`,
        details: { kind: 'bind', key: body?.key || body?.entry_id, rel: body?.rel || '' },
      })
      .catch(() => {});
    return result;
  }

  @Get('projects/:id/music')
  @SkipThrottle()
  @ApiOperation({ summary: '读取本集配乐提示词 MUSIC-* 文本条目与提示级检查' })
  music(@Param('id') id: string, @Query('ep') ep?: string): Promise<any> {
    return this.json(
      `/api/projects/${encodeURIComponent(id)}/music?ep=${encodeURIComponent(ep || '')}`,
      { timeoutMs: 15000 },
    );
  }

  @Post('projects/:id/preflight')
  @SkipThrottle()
  @ApiOperation({ summary: '开跑前体检：模型探活、依赖、输出上限与步数/耗时预估（只读）' })
  preflight(
    @Param('id') id: string,
    @Body() body: any,
    @Query('ep') ep?: string,
  ): Promise<any> {
    return this.json(
      `/api/projects/${encodeURIComponent(id)}/preflight?ep=${encodeURIComponent(ep || '')}`,
      { method: 'POST', body: body || {}, timeoutMs: 60000 },
    );
  }

  @Get('projects/:id/review-loop')
  @SkipThrottle()
  @ApiOperation({ summary: '审查报告 REV-* 问题单解析与责任阶段路由（只读）' })
  reviewLoop(@Param('id') id: string, @Query('ep') ep?: string): Promise<any> {
    return this.json(
      `/api/projects/${encodeURIComponent(id)}/review-loop?ep=${encodeURIComponent(ep || '')}`,
      { timeoutMs: 20000 },
    );
  }

  @Get('projects/:id/usage-stats')
  @SkipThrottle()
  @ApiOperation({ summary: '各阶段 token/耗时分位数、截断率与门禁一次通过率' })
  usageStats(@Param('id') id: string): Promise<any> {
    return this.json(
      `/api/projects/${encodeURIComponent(id)}/usage-stats`,
      { timeoutMs: 20000 },
    );
  }

  @Get('projects/:id/qa')
  @SkipThrottle()
  @ApiOperation({ summary: '只读问答抽屉（为什么锁着/喂了什么/影响谁/上版改了什么），不调模型' })
  qa(
    @Param('id') id: string,
    @Query('ep') ep?: string,
    @Query('stage') stage?: string,
  ): Promise<any> {
    return this.json(
      `/api/projects/${encodeURIComponent(id)}/qa?ep=${encodeURIComponent(ep || '')}` +
        `&stage=${encodeURIComponent(stage || '')}`,
      { timeoutMs: 20000 },
    );
  }

  @Get('projects/:id/images/delivery')
  @SkipThrottle()
  @ApiOperation({ summary: '本集图片绑定覆盖率、缺图清单与交付汇总' })
  imageDelivery(@Param('id') id: string, @Query('ep') ep?: string): Promise<any> {
    return this.json(
      `/api/projects/${encodeURIComponent(id)}/images/delivery?ep=${encodeURIComponent(ep || '')}`,
      { timeoutMs: 20000 },
    );
  }

  @Get('projects/:id/images/batch')
  @SkipThrottle()
  @ApiOperation({ summary: '查询后台批量出图进度与候选结果' })
  imageBatchStatus(@Param('id') id: string, @Query('batch_id') batchId?: string): Promise<any> {
    return this.json(
      `/api/projects/${encodeURIComponent(id)}/images/batch?batch_id=${encodeURIComponent(batchId || '')}`,
      { timeoutMs: 15000 },
    );
  }

  @Post('projects/:id/images/batch')
  @SkipThrottle()
  @ApiOperation({ summary: '启动后台批量出图（只生成候选图，人工确认后才进正式图库）' })
  async imageBatchStart(
    @Param('id') id: string,
    @Body() body: any,
    @Query('ep') ep?: string,
  ): Promise<any> {
    const result = await this.json(
      `/api/projects/${encodeURIComponent(id)}/images/batch?ep=${encodeURIComponent(ep || '')}`,
      { method: 'POST', body: body || {}, timeoutMs: 30000 },
    );
    await this.audit
      .log({
        action: 'create',
        resource: 'drama_image',
        resourceId: `${id}/${ep || ''}`,
        details: { kind: 'batch_generate', count: body?.count || 1, keys: (body?.keys || []).length || 'auto-unbound' },
      })
      .catch(() => {});
    return result;
  }

  @Post('projects/:id/images/local-dir')
  @SkipThrottle()
  @ApiOperation({ summary: '设置图片产出在服务器上的本地保存目录与自动落盘开关' })
  async imageLocalDir(@Param('id') id: string, @Body() body: any, @Query('ep') ep?: string): Promise<any> {
    const result = await this.json(
      `/api/projects/${encodeURIComponent(id)}/images/local-dir?ep=${encodeURIComponent(ep || '')}`,
      { method: 'POST', body: body || {}, timeoutMs: 20000 },
    );
    await this.audit
      .log({
        action: 'update',
        resource: 'drama_image',
        resourceId: `${id}/${ep || ''}`,
        details: { kind: 'local_dir_setting', local_dir: body?.local_dir || '' },
      })
      .catch(() => {});
    return result;
  }

  @Post('projects/:id/images/batch-stop')
  @SkipThrottle()
  @ApiOperation({ summary: '停止当前正在跑的批量出图任务（当前这张完成后停）' })
  imageBatchStop(@Param('id') id: string, @Body() body: any, @Query('ep') ep?: string): Promise<any> {
    return this.json(
      `/api/projects/${encodeURIComponent(id)}/images/batch-stop?ep=${encodeURIComponent(ep || '')}`,
      { method: 'POST', body: body || {}, timeoutMs: 15000 },
    );
  }

  @Post('projects/:id/images/pack-zip')
  @SkipThrottle()
  @ApiOperation({ summary: '把本集已确认保存的图片打包成 zip 到导出目录供下载' })
  imagePackZip(@Param('id') id: string, @Body() body: any, @Query('ep') ep?: string): Promise<any> {
    return this.json(
      `/api/projects/${encodeURIComponent(id)}/images/pack-zip?ep=${encodeURIComponent(ep || '')}`,
      { method: 'POST', body: body || {}, timeoutMs: 60000 },
    );
  }

  @Get('projects/:id/contract-check')
  @SkipThrottle()
  @ApiOperation({ summary: '4 产物契约 manifest 与跨条目引用完整性检查（blocker/warning 分级）' })
  contractCheck(@Param('id') id: string, @Query('ep') ep?: string): Promise<any> {
    return this.json(
      `/api/projects/${encodeURIComponent(id)}/contract-check?ep=${encodeURIComponent(ep || '')}`,
      { timeoutMs: 30000 },
    );
  }

  @Get('projects/:id/cost-report')
  @SkipThrottle()
  @ApiOperation({ summary: '成本质量周报与趋势：按周/按集聚合、一次通过率与两周基线对比' })
  costReport(@Param('id') id: string): Promise<any> {
    return this.json(
      `/api/projects/${encodeURIComponent(id)}/cost-report`,
      { timeoutMs: 30000 },
    );
  }

  @Get('projects/:id/delivery-report')
  @SkipThrottle()
  @ApiOperation({ summary: '开工台/交付台全季汇总：跨集门禁矩阵、未绑定图、MUSIC 缺类、契约问题' })
  deliveryReport(@Param('id') id: string): Promise<any> {
    return this.json(
      `/api/projects/${encodeURIComponent(id)}/delivery-report`,
      { timeoutMs: 60000 },
    );
  }

  @Post('projects/:id/comfy/template')
  @SkipThrottle()
  @ApiOperation({ summary: '上传 ComfyUI API 格式工作流模板（写入项目 模板.json）' })
  async saveComfyTemplate(@Param('id') id: string, @Body() body: any): Promise<any> {
    const result = await this.json(
      `/api/projects/${encodeURIComponent(id)}/comfy/template`,
      { method: 'POST', body: body || {}, timeoutMs: 30000 },
    );
    await this.audit
      .log({ action: 'update', resource: 'drama_project', resourceId: id, details: { kind: 'comfy_template' } })
      .catch(() => {});
    return result;
  }

  @Post('projects/:id/comfy/mapping')
  @SkipThrottle()
  @ApiOperation({ summary: '保存 ComfyUI 节点字段映射到项目设置' })
  saveComfyMapping(@Param('id') id: string, @Body() body: any): Promise<any> {
    return this.json(
      `/api/projects/${encodeURIComponent(id)}/comfy/mapping`,
      { method: 'POST', body: body || {}, timeoutMs: 30000 },
    );
  }

  // ================= AI 生产 =================

  @Post('projects/:id/run/:stage')
  @SkipThrottle()
  @ApiOperation({ summary: 'AI 生成某阶段内容（流式）' })
  async runStage(
    @Req() req: Request,
    @Res() res: Response,
    @Param('id') id: string,
    @Param('stage') stage: string,
    @Body() dto: RunStageDto,
    @Query('ep') ep?: string,
  ): Promise<void> {
    // 标注业务语义（由全局拦截器统一落库，一条请求一条记录）
    await this.audit
      .log({
        action: 'ai_generate',
        resource: 'drama_doc',
        resourceId: `${id}/${ep || ''}/${stage}`,
        details: { stage, episode: ep, instruction: dto?.instruction },
      })
      .catch(() => {});

    await this.svc.streamSse(
      res,
      `/api/projects/${encodeURIComponent(id)}/run/${encodeURIComponent(stage)}?ep=${encodeURIComponent(ep || '')}`,
      { instruction: dto?.instruction || '' },
    );
  }

  @Post('projects/:id/gate/:stage')
  @ApiOperation({ summary: '跑某阶段的门禁检查' })
  gate(
    @Param('id') id: string,
    @Param('stage') stage: string,
    @Query('ep') ep?: string,
  ): Promise<any> {
    return this.json(
      `/api/projects/${encodeURIComponent(id)}/gate/${encodeURIComponent(stage)}?ep=${encodeURIComponent(ep || '')}`,
      { method: 'POST', body: {}, timeoutMs: 60000 },
    );
  }

  @Post('projects/:id/gate/:stage/fix')
  @SkipThrottle()
  @ApiOperation({ summary: '门禁未通过时让 AI 按问题单修复文档并重跑门禁（SSE）' })
  async fixGate(
    @Res() res: Response,
    @Param('id') id: string,
    @Param('stage') stage: string,
    @Body() body?: { instruction?: string; extra_blockers?: any[]; use_cloud?: boolean; upgrade_reason?: string },
    @Query('ep') ep?: string,
  ): Promise<void> {
    // 修复要模型按问题单重写整份文档再重跑官方门禁（可能几分钟）：
    // 走 SSE 透传，sidecar 每 5 秒发心跳，不会被链路上的读超时掐断。
    // extra_blockers 供审查报告 REV-* 回修传入定向修改要求（即便原文已过门禁也改写）。
    const payload: Record<string, any> = { instruction: body?.instruction || '' };
    if (Array.isArray(body?.extra_blockers) && body!.extra_blockers!.length) {
      payload.extra_blockers = body!.extra_blockers;
    }
    if (body?.use_cloud === true) payload.use_cloud = true;
    if (typeof body?.upgrade_reason === 'string' && body.upgrade_reason) {
      payload.upgrade_reason = body.upgrade_reason;
    }
    await this.svc.streamSse(
      res,
      `/api/projects/${encodeURIComponent(id)}/gate/${encodeURIComponent(stage)}/fix?ep=${encodeURIComponent(ep || '')}`,
      payload,
      600000,
    );
  }

  @Post('projects/:id/translate')
  @SkipThrottle()
  @ApiOperation({ summary: '把单条英文提示词翻成中文（SSE 透传，只给界面阅读，不改文档）' })
  async translatePrompt(
    @Res() res: Response,
    @Param('id') id: string,
    @Body() body: { text?: string },
    @Query('ep') ep?: string,
  ): Promise<void> {
    // 译文要等模型逐字吐，链路最短的 proxy_read_timeout 只有 15s，仍走 SSE + 心跳。
    await this.svc.streamSse(
      res,
      `/api/projects/${encodeURIComponent(id)}/translate?ep=${encodeURIComponent(ep || '')}`,
      { text: body?.text || '' },
      300000,
    );
  }

  // ================= 流水线编排 =================
  // 「逐步确认」和「一键跑本集」都走 sidecar 的 pipeline：多阶段串在一条 SSE 里，
  // 每一步单独发 step_start / step_done，前端能看见现在在第几步。
  // 编排状态（跑到哪、断点在哪）由 sidecar 写进项目里的 .cdzl-pipeline.json。

  @Get('projects/:id/pipeline')
  @SkipThrottle()
  @ApiOperation({ summary: '流水线快照（上次跑到哪 + 当前计划 + 模型来源）' })
  pipeline(@Param('id') id: string, @Query('ep') ep?: string): Promise<any> {
    return this.json(
      `/api/projects/${encodeURIComponent(id)}/pipeline?ep=${encodeURIComponent(ep || '')}`,
      { timeoutMs: 15000 },
    );
  }

  @Get('projects/:id/inject/:stage')
  @SkipThrottle()
  @ApiOperation({ summary: '这一步会注入什么（不调模型）：技能正文 / 参考资料 / 上游产物' })
  inject(
    @Param('id') id: string,
    @Param('stage') stage: string,
    @Query('ep') ep?: string,
  ): Promise<any> {
    return this.json(
      `/api/projects/${encodeURIComponent(id)}/inject/${encodeURIComponent(stage)}` +
        `?ep=${encodeURIComponent(ep || '')}`,
      { timeoutMs: 15000 },
    );
  }

  @Post('projects/:id/pipeline/run')
  @SkipThrottle()
  @ApiOperation({ summary: '跑流水线（流式）：mode=step 逐步确认 / mode=auto 一键跑本集' })
  async runPipeline(
    @Req() req: Request,
    @Res() res: Response,
    @Param('id') id: string,
    @Body() dto: RunPipelineDto,
    @Query('ep') ep?: string,
  ): Promise<void> {
    await this.audit
      .log({
        action: 'ai_generate',
        resource: 'drama_pipeline',
        resourceId: `${id}/${ep || ''}`,
        details: {
          mode: dto?.mode || 'step',
          stage: dto?.stage,
          overwrite: dto?.overwrite === true,
          instruction: dto?.instruction,
          batch_episodes: dto?.batch_episodes,
        },
      })
      .catch(() => {});

    // 一键跑整集是「八步串行」，单步可能就要好几分钟，超时给足一小时；
    // 整季连跑可能跨多集，放宽到 6 小时。真正的停止由前端调 pipeline/stop 触发，不靠这个超时。
    await this.svc.streamSse(
      res,
      `/api/projects/${encodeURIComponent(id)}/pipeline/run?ep=${encodeURIComponent(ep || '')}`,
      {
        mode: dto?.mode || 'step',
        instruction: dto?.instruction || '',
        stage: dto?.stage || '',
        stages: Array.isArray(dto?.stages) ? dto!.stages.filter((s) => typeof s === 'string' && s) : undefined,
        include_optional: dto?.include_optional === true,
        overwrite: dto?.overwrite === true,
        all_episodes: dto?.all_episodes === true,
        use_cloud: dto?.use_cloud === true,
        upgrade_reason: dto?.upgrade_reason || '',
        batch_episodes: Array.isArray(dto?.batch_episodes)
          ? dto!.batch_episodes.filter((s) => typeof s === 'string' && s.trim()).map((s) => s.trim().toUpperCase())
          : undefined,
      },
      dto?.all_episodes === true || (Array.isArray(dto?.batch_episodes) && dto!.batch_episodes.length > 0)
        ? 6 * 3600 * 1000
        : 3600000,
    );
  }

  @Post('projects/:id/pipeline/stop')
  @SkipThrottle()
  @ApiOperation({ summary: '停止流水线（已生成的内容不落盘）' })
  stopPipeline(@Param('id') id: string, @Query('ep') ep?: string): Promise<any> {
    return this.json(
      `/api/projects/${encodeURIComponent(id)}/pipeline/stop?ep=${encodeURIComponent(ep || '')}`,
      { method: 'POST', body: {}, timeoutMs: 15000 },
    );
  }

  // ================= 连载记忆（文本层） =================
  // 记忆是项目目录「记忆/」下的 7 份 Markdown，读写与 22 项一致性检查都在 sidecar，
  // 后端只做鉴权与搬运；不另存数据库，避免出现第二份「记忆真相」。

  @Get('projects/:id/memory')
  @SkipThrottle()
  @ApiOperation({ summary: '读取连载记忆（7 份文件 + 一致性检查）' })
  memory(@Param('id') id: string, @Query('ep') ep?: string): Promise<any> {
    return this.json(
      `/api/projects/${encodeURIComponent(id)}/memory?ep=${encodeURIComponent(ep || '')}`,
      { timeoutMs: 30000 },
    );
  }

  @Put('projects/:id/memory/:name')
  @SkipThrottle()
  @ApiOperation({ summary: '保存某一封记忆文件（key 或中文文件名）' })
  saveMemory(
    @Param('id') id: string,
    @Param('name') name: string,
    @Body() body: any,
  ): Promise<any> {
    return this.json(`/api/projects/${encodeURIComponent(id)}/memory/${encodeURIComponent(name)}`, {
      method: 'PUT',
      body: { text: body?.text ?? '' },
      timeoutMs: 30000,
    });
  }

  @Post('projects/:id/memory/check')
  @SkipThrottle()
  @ApiOperation({ summary: '运行 22 项一致性检查（不改文件）' })
  memoryCheck(@Param('id') id: string, @Query('ep') ep?: string): Promise<any> {
    return this.json(
      `/api/projects/${encodeURIComponent(id)}/memory/check?ep=${encodeURIComponent(ep || '')}`,
      { method: 'POST', body: {}, timeoutMs: 30000 },
    );
  }

  @Post('projects/:id/memory/sync')
  @SkipThrottle()
  @ApiOperation({ summary: '从现有文档追加式同步硬事实到记忆（不覆盖手写内容）' })
  memorySync(@Param('id') id: string, @Query('ep') ep?: string): Promise<any> {
    return this.json(
      `/api/projects/${encodeURIComponent(id)}/memory/sync?ep=${encodeURIComponent(ep || '')}`,
      { method: 'POST', body: {}, timeoutMs: 60000 },
    );
  }

  @Get('projects/:id/pack')
  @ApiOperation({ summary: '打包本集交付物' })
  pack(@Param('id') id: string, @Query('ep') ep?: string): Promise<any> {
    return this.json(`/api/projects/${encodeURIComponent(id)}/pack?ep=${encodeURIComponent(ep || '')}`, {
      timeoutMs: 60000,
    });
  }

  @Post('projects/:id/export')
  @ApiOperation({ summary: '导出本集交付文件' })
  export(@Param('id') id: string, @Body() body: any, @Query('ep') ep?: string): Promise<any> {
    return this.json(`/api/projects/${encodeURIComponent(id)}/export?ep=${encodeURIComponent(ep || '')}`, {
      method: 'POST',
      body: body || {},
      timeoutMs: 180000,
    });
  }
}
