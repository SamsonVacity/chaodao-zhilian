/**
 * cdzl-meme sidecar 客户端。
 *
 * sidecar 只监听 127.0.0.1，不暴露公网、不带 JWT。
 * 这里做三件事：同步调用渲染接口、把上游错误原样透传、缓存模板元信息和预览图。
 */
import { HttpException, Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { GIF_TEMPLATE_KEYS } from './gif-templates';

export interface MemeTemplateInfo {
  key: string;
  name: string;
  description: string;
  tags: string[];
  type: 'static' | 'gif';
  minTexts: number;
  maxTexts: number;
  defaultTexts: string[];
  minImages: number;
  maxImages: number;
}

export interface MemeImageBytes {
  buffer: Buffer;
  contentType: string;
}

interface CachedPreview {
  at: number;
  value: MemeImageBytes;
}

@Injectable()
export class MemeSidecarService {
  private readonly logger = new Logger('MemeSidecar');
  private readonly base = (process.env.MEME_BASE_URL || 'http://127.0.0.1:18005').replace(/\/+$/, '');
  private readonly timeoutMs = Number(process.env.MEME_REQUEST_TIMEOUT_MS || 30000);
  private templatesCache: { at: number; value: MemeTemplateInfo[] } | null = null;
  private previewCache = new Map<string, CachedPreview>();

  /** 拉取并归一化模板元信息。5 分钟缓存，sidecar 重启后最多滞后 5 分钟。 */
  async getTemplates(): Promise<MemeTemplateInfo[]> {
    if (this.templatesCache && Date.now() - this.templatesCache.at < 5 * 60 * 1000) {
      return this.templatesCache.value;
    }

    const [keysRaw, infosRaw] = await Promise.all([
      this.requestJson<any>('/meme/keys'),
      this.requestJson<any>('/meme/infos'),
    ]);

    const keys = Array.isArray(keysRaw)
      ? keysRaw.map(String)
      : keysRaw && typeof keysRaw === 'object'
        ? Object.keys(keysRaw)
        : [];

    const infoMap = new Map<string, any>();
    if (Array.isArray(infosRaw)) {
      for (const item of infosRaw) {
        if (item && typeof item === 'object' && item.key) infoMap.set(String(item.key), item);
      }
    } else if (infosRaw && typeof infosRaw === 'object') {
      for (const [key, value] of Object.entries(infosRaw)) infoMap.set(key, value);
    }

    const value = keys.map((key) => {
      const info = infoMap.get(key) || {};
      const params = info.params && typeof info.params === 'object' ? info.params : {};
      const minTexts = Math.max(0, Number(params.min_texts) || 0);
      const maxTexts = Math.max(minTexts, Number(params.max_texts) || minTexts);
      const minImages = Math.max(0, Number(params.min_images) || 0);
      const maxImages = Math.max(minImages, Number(params.max_images) || minImages);
      return {
        key,
        // sidecar 没有展示名字，中文关键词比英文 key 更适合做卡片标题。
        name: String(info.name || info.display_name || info.displayName || info.keywords?.[0] || key),
        description: String(info.description || info.brief || ''),
        tags: Array.isArray(info.tags) ? info.tags.map(String) : [],
        type: GIF_TEMPLATE_KEYS.has(key) ? ('gif' as const) : ('static' as const),
        minTexts,
        maxTexts,
        defaultTexts: Array.isArray(params.default_texts) ? params.default_texts.map(String) : [],
        minImages,
        maxImages,
      };
    });

    this.templatesCache = { at: Date.now(), value };
    return value;
  }

  /** 上传源图，返回 sidecar 的临时 image_id（10 分钟内有效）。 */
  async uploadImage(buffer: Buffer, filename: string, mimeType: string): Promise<string> {
    const form = new FormData();
    const bytes = Uint8Array.from(buffer);
    form.append('file', new Blob([bytes], { type: mimeType || 'application/octet-stream' }), filename);
    const data = await this.requestJson<{ image_id?: string }>('/image/upload/multipart', {
      method: 'POST',
      body: form,
    });
    if (!data?.image_id) throw new HttpException('渲染服务未返回 image_id', 502);
    return data.image_id;
  }

  /** 调用模板生成，返回临时 image_id。 */
  async generate(
    key: string,
    images: Array<{ name: string; id: string }>,
    texts: string[],
    options: Record<string, unknown>,
  ): Promise<string> {
    const data = await this.requestJson<{ image_id?: string }>(
      `/memes/${encodeURIComponent(key)}`,
      {
        method: 'POST',
        body: { images, texts, options },
      },
    );
    if (!data?.image_id) throw new HttpException('渲染服务未返回 image_id', 502);
    return data.image_id;
  }

  /** 立刻把临时图片取回，sidecar 的临时文件 10 分钟后会清理。 */
  async fetchImage(imageId: string): Promise<MemeImageBytes> {
    const url = `${this.base}/image/${encodeURIComponent(imageId)}`;
    let response: Response;
    try {
      response = await fetch(url, { signal: AbortSignal.timeout(this.timeoutMs) });
    } catch (error: any) {
      throw new ServiceUnavailableException(`取回渲染结果失败：${error?.message || error}`);
    }
    if (!response.ok) await this.throwUpstreamError(response);
    const buffer = Buffer.from(await response.arrayBuffer());
    return {
      buffer,
      contentType: response.headers.get('content-type') || 'application/octet-stream',
    };
  }

  /** 模板预览图。sidecar 的预览只吃 options，不吃用户文案。 */
  async getPreview(key: string): Promise<MemeImageBytes> {
    const cached = this.previewCache.get(key);
    if (cached && Date.now() - cached.at < 10 * 60 * 1000) return cached.value;

    const data = await this.requestJson<{ image_id?: string }>(
      `/memes/${encodeURIComponent(key)}/preview`,
      { method: 'POST', body: { options: {} } },
    );
    if (!data?.image_id) throw new HttpException('渲染服务未返回预览 image_id', 502);
    const value = await this.fetchImage(data.image_id);
    this.previewCache.set(key, { at: Date.now(), value });
    return value;
  }

  private async requestJson<T>(path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
    const headers = new Headers();
    let body: BodyInit | undefined;
    if (init.body instanceof FormData) {
      body = init.body;
    } else if (init.body !== undefined) {
      headers.set('Content-Type', 'application/json');
      body = JSON.stringify(init.body);
    }

    let response: Response;
    try {
      response = await fetch(`${this.base}${path}`, {
        method: init.method || 'GET',
        headers,
        body,
        signal: AbortSignal.timeout(this.timeoutMs),
      });
    } catch (error: any) {
      throw new ServiceUnavailableException(
        `表情渲染服务不可达（cdzl-meme 是否运行在 ${this.base}？）：${error?.message || error}`,
      );
    }
    if (!response.ok) await this.throwUpstreamError(response);
    return (await response.json()) as T;
  }

  private async throwUpstreamError(response: Response): Promise<never> {
    const text = await response.text();
    let message = text || `渲染服务返回 ${response.status}`;
    try {
      const parsed = JSON.parse(text);
      message = parsed?.message || parsed?.error || message;
    } catch {
      /* 上游返回的不是 JSON，直接用原文 */
    }
    this.logger.warn(`sidecar ${response.status}: ${message}`);
    throw new HttpException(message, response.status);
  }
}
