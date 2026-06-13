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
  cost?: number;
  latencyMs?: number;
  statusCode?: number;
  success?: boolean;
  errorMessage?: string;
  userIp?: string;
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
