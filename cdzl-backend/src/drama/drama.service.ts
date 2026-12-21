/**
 * 短剧工坊 → cdzl-drama sidecar 的唯一通道
 *
 * 一条铁律：**写操作也走 sidecar，后端不另立数据库**。
 *
 * 短剧项目的数据真相在文件系统：剧集/EP001/剧本.md 这类中文五件套，
 * 官方门禁（creator_markdown_check.py）认的也是这些文件名和目录结构。
 * sidecar 是唯一同时认识"官方规则"和"实际文件"的一方。
 * 后端如果自己存一份项目表，就会出现第二套状态机，
 * 迟早出现"看板说通过了、门禁说没过"这种分叉。
 *
 * 所以这里只做三件事：搬运字节、翻译错误、透传流。
 */
import { Inject, Injectable, HttpException, Logger, Scope, ServiceUnavailableException } from '@nestjs/common';
import { REQUEST } from '@nestjs/core';
import { personalScope } from '../auth/workspace-scope';

export interface DramaUpstreamOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'DELETE';
  body?: any;
  query?: Record<string, string | number | undefined>;
  /** 超时（毫秒）。AI 生成走流式，这里不用它 */
  timeoutMs?: number;
}

@Injectable({ scope: Scope.REQUEST })
export class DramaService {
  private readonly logger = new Logger('Drama');

  constructor(@Inject(REQUEST) private readonly request: { user: { id: string } }) {}

  /**
   * 原生 HTTP 透传（图片 / 视频 / 文件直链）用的身份头。
   * 只对短剧服务本身返回凭据；同源校验失败或指向外部地址（如 SPTP）时返回空对象，
   * 避免把服务密钥带给第三方端口。
   */
  upstreamAuthHeaders(target: URL): Record<string, string> {
    if (target.origin !== new URL(this.base).origin) return {};
    return this.ownerHeaders(target);
  }

  private ownerHeaders(url: URL) {
    const scope = personalScope(this.request.user);
    const key = process.env.DRAMA_SERVICE_KEY;
    if (!key || !/^[!-~]{32,256}$/.test(key)) {
      throw new ServiceUnavailableException('短剧服务身份配置不可用');
    }
    if (url.origin !== new URL(this.base).origin || url.username || url.password ||
        !['http:', 'https:'].includes(url.protocol)) {
      throw new ServiceUnavailableException('短剧服务目标地址不匹配');
    }
    return {
      'X-CDZL-Owner': Buffer.from(scope.ownerId, 'utf8').toString('base64url'),
      'X-CDZL-Service-Key': key,
    };
  }

  /** sidecar 地址：默认本机 8790，可用 DRAMA_BASE_URL 覆盖 */
  readonly base = (process.env.DRAMA_BASE_URL || 'http://127.0.0.1:8790').replace(/\/+$/, '');

  /**
   * 调 sidecar 的 JSON 接口。
   * 上游不可达 → 503；上游报错 → 原样保留它的状态码与文案
   * （sidecar 的 409「需要先通过 XX」这类信息对用户很有用，不能吞掉）。
   */
  async json<T = any>(path: string, opts: DramaUpstreamOptions = {}): Promise<T> {
    const url = new URL(path, this.base);
    if (opts.query) {
      for (const [k, v] of Object.entries(opts.query)) {
        if (v !== undefined && v !== null && v !== '') url.searchParams.set(k, String(v));
      }
    }
    const method = opts.method || 'GET';
    const init: any = {
      method,
      redirect: 'error',
      headers: this.ownerHeaders(url),
      signal: AbortSignal.timeout(opts.timeoutMs ?? 30000),
    };
    if (method !== 'GET' && opts.body !== undefined) {
      init.headers['Content-Type'] = 'application/json';
      init.body = JSON.stringify(opts.body);
    }

    let up: Response;
    try {
      up = await fetch(url, init);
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
    try {
      return JSON.parse(text) as T;
    } catch {
      return text as any;
    }
  }

  /**
   * SSE 透传：AI 生成是流式的，浏览器必须边收边显示，
   * 否则一个 800 字的剧本要等模型跑完才出字，体验等于没有 AI。
   *
   * 两个容易踩的点：
   *  1. 浏览器关掉页面要中断上游，否则模型还在白跑 —— 挂 res.on('close') 主动 abort
   *  2. 反向代理会缓冲 SSE，必须显式关掉（X-Accel-Buffering: no）
   */
  async streamSse(
    res: any,
    path: string,
    body: any,
    timeoutMs = 900000,
  ): Promise<void> {
    const url = new URL(path, this.base);
    const owner = this.ownerHeaders(url);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    res.on('close', () => controller.abort());

    let up: Response;
    try {
      up = await fetch(url, {
        method: 'POST',
        redirect: 'error',
        headers: {
          ...owner,
          'Content-Type': 'application/json',
          Accept: 'text/event-stream',
        },
        body: JSON.stringify(body || {}),
        signal: controller.signal,
      });
    } catch (e: any) {
      clearTimeout(timer);
      if (controller.signal.aborted) {
        if (!res.headersSent) res.status(499).end();
        return;
      }
      throw new ServiceUnavailableException(`短剧服务不可达：${e?.message || e}`);
    }

    if (!up.ok) {
      clearTimeout(timer);
      const text = await up.text();
      let msg = text;
      try {
        msg = JSON.parse(text)?.error || text;
      } catch {
        /* 原文 */
      }
      throw new HttpException(msg || `短剧服务返回 ${up.status}`, up.status);
    }

    res.status(200);
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    const reader = up.body!.getReader();
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        res.write(Buffer.from(value));
      }
    } catch (e: any) {
      // 客户端主动断开是常态，不当错误报
      if (!controller.signal.aborted) {
        this.logger.warn(`SSE 中断：${e?.message || e}`);
        try {
          res.write(`event: error\ndata: ${JSON.stringify({ message: `生成中断：${e?.message || e}` })}\n\n`);
        } catch {
          /* 连接已断，写不进去就算了 */
        }
      }
    } finally {
      clearTimeout(timer);
      res.end();
    }
  }
}
