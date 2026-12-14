import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Log } from './log.entity';

export interface CreateLogDto {
  tokenId?: number;
  tokenName?: string;
  model?: string;
  type: string;
  promptTokens?: number;
  completionTokens?: number;
  totalTokens?: number;
  imageCount?: number;
  cost?: number;
  latencyMs?: number;
  statusCode?: number;
  success?: boolean;
  errorMessage?: string;
  userIp?: string;
  tag?: string;
}

/**
 * 来源标签（请求头 X-CDZL-Tag）：调用方说明这次调用是哪个应用、哪个项目、哪一步干的，
 * 用量日志据此按项目归账。头是外部可控输入，这里只放行有限的字符并截断：
 * 标签形如 drama:<项目>:<阶段>[:<分集>]，各段由调用方 percent-encoding 成 ASCII，
 * 这里解回来再过滤（中文项目名保留，控制字符与空白一律去掉）。
 */
export const TAG_HEADER = 'x-cdzl-tag';
export const TAG_MAX_LEN = 120;

export function sanitizeTag(raw: unknown): string | null {
  if (raw === undefined || raw === null) return null;
  const value = Array.isArray(raw) ? String(raw[0] ?? '') : String(raw);
  let text = value.trim();
  if (!text) return null;
  try {
    text = decodeURIComponent(text);
  } catch {
    // 不是合法的 percent-encoding：按原样处理，下面还有字符白名单兜底
  }
  text = text.replace(/[^\p{Script=Han}A-Za-z0-9._:\-]/gu, '').slice(0, TAG_MAX_LEN);
  return text || null;
}

/**
 * 异步批量日志写入服务
 *
 * 日志先进入内存缓冲区，每 5 秒或达到 100 条时批量写入数据库，
 * 减少数据库压力，提升代理层吞吐量。
 */
@Injectable()
export class LogsBufferService implements OnModuleDestroy {
  private readonly logger = new Logger(LogsBufferService.name);
  private buffer: CreateLogDto[] = [];
  private flushTimer: ReturnType<typeof setInterval> | null = null;
  private readonly BATCH_SIZE = 100;
  private readonly FLUSH_INTERVAL_MS = 5000;
  private flushing = false;

  constructor(
    @InjectRepository(Log)
    private readonly logRepo: Repository<Log>,
  ) {
    this.flushTimer = setInterval(() => this.flush(), this.FLUSH_INTERVAL_MS);
  }

  onModuleDestroy() {
    if (this.flushTimer) clearInterval(this.flushTimer);
    this.flush();
  }

  add(dto: CreateLogDto) {
    this.buffer.push(dto);
    if (this.buffer.length >= this.BATCH_SIZE) {
      this.flush();
    }
  }

  async flush() {
    if (this.flushing || this.buffer.length === 0) return;

    this.flushing = true;
    const batch = this.buffer.splice(0, this.BATCH_SIZE);

    try {
      const entities = batch.map(dto =>
        this.logRepo.create({
          ...dto,
          totalTokens: dto.totalTokens ?? (dto.promptTokens ?? 0) + (dto.completionTokens ?? 0),
        }),
      );
      await this.logRepo.save(entities);
      this.logger.debug(`批量写入 ${entities.length} 条日志`);
    } catch (err: any) {
      this.logger.error(`批量写入日志失败: ${err.message}`);
      this.buffer.unshift(...batch);
    } finally {
      this.flushing = false;
    }
  }

  getBufferSize(): number {
    return this.buffer.length;
  }
}
