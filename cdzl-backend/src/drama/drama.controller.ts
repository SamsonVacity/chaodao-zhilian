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
import { AuditService } from '../audit/audit.service';
import { Public } from '../common/decorators/public.decorator';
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
export class DramaController {
  private readonly logger = new Logger('Drama');

  constructor(
    private readonly svc: DramaService,
    private readonly audit: AuditService,
  ) {}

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

    const upstream = http.request(
      {
        hostname: url.hostname,
        port: url.port || 80,
        path: url.pathname + url.search,
        method: 'GET',
        headers,
      },
      (up) => {
        res.status(up.statusCode || 502);
        for (const [k, v] of Object.entries(up.headers)) {
          if (v !== undefined) res.setHeader(k, v as string | string[]);
        }
        up.pipe(res);
      },
    );
    upstream.setTimeout(timeoutMs, () => upstream.destroy());
    upstream.on('error', () => {
      if (!res.headersSent) {
        res.status(502).json({
          code: 502,
          message: '短剧服务不可达',
          data: null,
        });
      } else {
        res.end();
      }
    });
    upstream.end();
  }

  // ================= 制作成果（SPTP 媒体目录服务，只读） =================
  // 台式机 D:\SPTP 的 sptp_server.py（8791）。看板页面可能经 SSO/域名走 HTTPS，
  // 页面里直接引用 http://192.168.31.188:8791 会被浏览器按混合内容拦掉，
  // 所以走后端同源转发；文件始终留在台式机，这里只做流式搬运（Range 原样透传）。

  @Get(['sptp', 'sptp/*path'])
  @Public()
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
  ): void {
    this.pipe(
      req,
      res,
      `/api/scan/${encodeURIComponent(id)}/file?rel=${encodeURIComponent(rel || '')}`,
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
  @ApiOperation({ summary: '回收站：删掉的项目 / 分集 / 文档都在这，可人工恢复' })
  trash(): Promise<any> {
    return this.json('/api/trash', { timeoutMs: 10000 });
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
  @SkipThrottle()
  @ApiOperation({ summary: '模型连通性探活：地址和密钥对不对得上' })
  llmProbe(): Promise<any> {
    // 探活要真发一次最小请求（Anthropic 那路会花 1 个 token），超时给宽一点
    return this.json('/api/llm/probe', { timeoutMs: 30000 });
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
        },
      })
      .catch(() => {});

    // 一键跑整集是「八步串行」，单步可能就要好几分钟，超时给足一小时；
    // 真正的停止由前端调 pipeline/stop 触发，不靠这个超时。
    await this.svc.streamSse(
      res,
      `/api/projects/${encodeURIComponent(id)}/pipeline/run?ep=${encodeURIComponent(ep || '')}`,
      {
        mode: dto?.mode || 'step',
        instruction: dto?.instruction || '',
        stage: dto?.stage || '',
        include_optional: dto?.include_optional === true,
        overwrite: dto?.overwrite === true,
      },
      3600000,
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
      timeoutMs: 120000,
    });
  }
}
