/**
 * 短剧进度看板透传（只读）
 *
 * 数据来自 .88 上的 cdzl-drama sidecar（Python 标准库，127.0.0.1:8790），
 * 这里只做两件事：鉴权（全站 JWT 守卫已覆盖）与字节搬运。
 * **不缓存、不加工、不算状态** —— 状态判定全部在 sidecar 的 scan.py 里，
 * 一旦后端也参与判定，「看板说的」和「门禁认的」就会慢慢分叉。
 */
import {
  Controller,
  Get,
  Post,
  Param,
  Query,
  Req,
  Res,
  HttpException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { SkipThrottle } from '@nestjs/throttler';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import * as http from 'http';

/** sidecar 地址：默认本机 8790，可用 DRAMA_BASE_URL 覆盖 */
const DRAMA_BASE = process.env.DRAMA_BASE_URL || 'http://127.0.0.1:8790';

@ApiTags('短剧进度看板')
@ApiBearerAuth()
// 看板每 3 秒轮询一次 scan，走全局限流（100/分钟）会和别的请求抢配额
@SkipThrottle()
@Controller('drama')
export class DramaController {
  /** 取 JSON：上游非 2xx 时把 sidecar 的 error 文案原样抛出去，便于前端提示 */
  private async json(
    pathAndQuery: string,
    timeoutMs = 30000,
    method: 'GET' | 'POST' = 'GET',
  ): Promise<any> {
    const url = new URL(pathAndQuery, DRAMA_BASE);
    let up: globalThis.Response;
    try {
      up = await fetch(url, { method, signal: AbortSignal.timeout(timeoutMs) });
    } catch (e: any) {
      throw new ServiceUnavailableException(
        `短剧服务不可达（cdzl-drama.service 是否在运行？）：${e?.message || e}`,
      );
    }
    const text = await up.text();
    if (!up.ok) {
      let msg = text;
      try {
        msg = JSON.parse(text)?.error || text;
      } catch {
        /* 上游返回的不是 JSON，直接用原文 */
      }
      throw new HttpException(msg || `短剧服务返回 ${up.status}`, up.status);
    }
    const ctype = up.headers.get('content-type') || '';
    if (!ctype.includes('application/json')) return text;
    try {
      return JSON.parse(text);
    } catch {
      return text;
    }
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
    const url = new URL(pathAndQuery, DRAMA_BASE);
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

  // ---------- 进度看板 ----------
  // 注意顺序：`scan/video` 必须排在 `scan/:id` 之前，否则 "video" 会被当成项目 id

  @Get('scan/video')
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
  @ApiOperation({ summary: '全量扫描：项目 × 集 × 阶段五态矩阵' })
  scan(): Promise<any> {
    // 大项目要读全部文档，给足 30 秒
    return this.json('/api/scan', 30000);
  }

  @Get('scan/:id')
  @ApiOperation({ summary: '单个项目的扫描结果' })
  project(@Param('id') id: string): Promise<any> {
    return this.json(`/api/scan/${encodeURIComponent(id)}`, 30000);
  }

  @Get('scan/:id/files')
  @ApiOperation({ summary: '项目文件清单' })
  files(@Param('id') id: string): Promise<any> {
    return this.json(`/api/scan/${encodeURIComponent(id)}/files`, 30000);
  }

  @Get('scan/:id/file')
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
  @ApiOperation({ summary: '跑一次官方门禁复核（只回结果，不落盘）' })
  recheck(@Param('id') id: string, @Query('ep') ep?: string): Promise<any> {
    return this.json(
      `/api/scan/${encodeURIComponent(id)}/recheck?ep=${encodeURIComponent(ep || '')}`,
      120000,
      'POST',
    );
  }

  // ---------- 文档正文（看板展开单元格时拉取） ----------

  @Get('projects/:id/doc/:stage')
  @ApiOperation({ summary: '读取某集某阶段的文档正文' })
  doc(
    @Param('id') id: string,
    @Param('stage') stage: string,
    @Query('ep') ep?: string,
  ): Promise<any> {
    return this.json(
      `/api/projects/${encodeURIComponent(id)}/doc/${encodeURIComponent(stage)}?ep=${encodeURIComponent(ep || '')}`,
      30000,
    );
  }
}
