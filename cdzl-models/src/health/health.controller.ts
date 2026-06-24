import { Controller, Get } from '@nestjs/common';
import { ApiTags, ApiOperation } from '@nestjs/swagger';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Channel } from '../channels/channel.entity';
import { Token } from '../tokens/token.entity';
import { Log } from '../logs/log.entity';
import { CacheService } from '../cache/cache.service';
import { Public } from '../common/decorators/public.decorator';

@ApiTags('健康检查')
@Controller()
export class HealthController {
  private readonly startTime = Date.now();

  constructor(
    @InjectRepository(Channel) private readonly channelRepo: Repository<Channel>,
    @InjectRepository(Token) private readonly tokenRepo: Repository<Token>,
    @InjectRepository(Log) private readonly logRepo: Repository<Log>,
    private readonly cacheService: CacheService,
  ) {}

  @Public()
  @Get('health')
  @ApiOperation({ summary: '健康检查' })
  async check() {
    const checks: Record<string, { status: string; latency?: number; detail?: string }> = {};

    const dbStart = Date.now();
    try {
      await this.channelRepo.count();
      checks.database = { status: 'healthy', latency: Date.now() - dbStart };
    } catch (err: any) {
      checks.database = { status: 'unhealthy', latency: Date.now() - dbStart, detail: err.message };
    }

    const cacheStart = Date.now();
    try {
      await this.cacheService.set('__health_check', '1', 10);
      await this.cacheService.get('__health_check');
      checks.cache = { status: 'healthy', latency: Date.now() - cacheStart };
    } catch (err: any) {
      checks.cache = { status: 'degraded', latency: Date.now() - cacheStart, detail: err.message };
    }

    const allHealthy = Object.values(checks).every(c => c.status === 'healthy' || c.status === 'degraded');

    return {
      status: allHealthy ? 'healthy' : 'unhealthy',
      version: '0.1.0',
      uptime: Math.floor((Date.now() - this.startTime) / 1000),
      timestamp: new Date().toISOString(),
      checks,
    };
  }

  @Public()
  @Get('health/ready')
  @ApiOperation({ summary: '就绪检查' })
  async ready() {
    try {
      await this.channelRepo.count();
      return { status: 'ready' };
    } catch {
      return { status: 'not_ready' };
    }
  }

  @Public()
  @Get('health/live')
  @ApiOperation({ summary: '存活检查' })
  live() {
    return { status: 'alive', uptime: Math.floor((Date.now() - this.startTime) / 1000) };
  }
}
