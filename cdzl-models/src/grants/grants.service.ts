import { Injectable, Logger, NotFoundException, BadRequestException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { TokenGrant } from './grant.entity';
import { TokensService } from '../tokens/tokens.service';
import { TokenEventBus } from '../tokens/token-event-bus.service';
import { LogsBufferService } from '../logs/logs-buffer.service';
import { TokenRevokedPayload } from '../tokens/token-events';

export interface GrantTargetInfo {
  key: string;
  label: string;
  mode: string;
  desc?: string;
  fields: string[];
  authorized: boolean;
  applied_at?: string;
  model?: string;
  base_url?: string;
}

export interface ApplyGrantDto {
  target: string;
  base_url?: string;
  model?: string;
  provider?: string;
  max_tokens?: number;
}

@Injectable()
export class GrantsService {
  private readonly logger = new Logger(GrantsService.name);

  /** 授权下发代理（cdzl-grant）的地址，只在本机回环 */
  private readonly grantEndpoint =
    process.env.GRANT_ENDPOINT || 'http://127.0.0.1:8791';
  private readonly grantToken = process.env.GRANT_AUTH_TOKEN || '';

  constructor(
    @InjectRepository(TokenGrant)
    private readonly grantRepo: Repository<TokenGrant>,
    private readonly tokensService: TokensService,
    private readonly logsBufferService: LogsBufferService,
    private readonly eventBus: TokenEventBus,
  ) {
    // 订阅令牌失效事件：令牌一失效，下游授权自动撤销
    this.eventBus.onRevoked((payload) => this.onTokenRevoked(payload));
  }

  // ---------- 与下发代理通信 ----------

  private async callGrant(path: string, body?: any, method = 'GET'): Promise<any> {
    const url = `${this.grantEndpoint}${path}`;
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (this.grantToken) headers['Authorization'] = `Bearer ${this.grantToken}`;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 60000);
    try {
      const resp = await fetch(url, {
        method,
        headers,
        body: body ? JSON.stringify(body) : undefined,
        signal: controller.signal,
      });
      const text = await resp.text();
      try {
        return JSON.parse(text);
      } catch {
        return { ok: resp.ok, error: text.slice(0, 300) };
      }
    } catch (e: any) {
      return { ok: false, error: `连不上授权下发代理（${this.grantEndpoint}）：${e?.message || e}` };
    } finally {
      clearTimeout(timer);
    }
  }

  // ---------- 查询 ----------

  /** 可授权的目标应用清单（含当前授权状态） */
  async listTargets(): Promise<GrantTargetInfo[]> {
    const res = await this.callGrant('/api/targets');
    if (!res?.ok) {
      this.logger.warn(`获取目标清单失败：${res?.error || '未知错误'}`);
      return [];
    }
    return res.targets || [];
  }

  /** 授权记录列表 */
  async findAll(params?: { tokenId?: number; targetKey?: string; status?: string }) {
    const qb = this.grantRepo.createQueryBuilder('g');
    if (params?.tokenId) qb.andWhere('g.tokenId = :tokenId', { tokenId: params.tokenId });
    if (params?.targetKey) qb.andWhere('g.targetKey = :targetKey', { targetKey: params.targetKey });
    if (params?.status) qb.andWhere('g.status = :status', { status: params.status });
    qb.orderBy('g.id', 'DESC');
    const data = await qb.getMany();

    // 补上令牌当前状态，便于界面显示「令牌已停用但授权还在」
    for (const g of data) {
      const token = await this.tokensService.findOne(g.tokenId).catch(() => null);
      (g as any).tokenStatus = token?.status;
      (g as any).tokenKeyMasked = token?.key
        ? `${token.key.slice(0, 8)}****${token.key.slice(-4)}`
        : null;
    }
    return data;
  }

  // ---------- 授权 ----------

  /**
   * 把令牌授权给某个应用服务：写入目标配置并使其生效。
   *
   * 走 cdzl-grant 代理下发，因为 models 服务在容器里，
   * 看不到宿主机文件也没法重启宿主机上的服务。
   */
  async apply(
    tokenId: number,
    dto: ApplyGrantDto,
    operator?: { id?: string; username?: string; nickname?: string },
  ): Promise<TokenGrant> {
    const token = await this.tokensService.findOne(tokenId);
    if (!token) throw new NotFoundException(`令牌 #${tokenId} 不存在`);

    const targets = await this.listTargets();
    const target = targets.find((t) => t.key === dto.target);
    if (!target) {
      throw new BadRequestException(
        `未知或不可授权的目标：${dto.target}（可用：${targets.map((t) => t.key).join(', ') || '无'}）`,
      );
    }

    // 模型名：优先用令牌对外暴露的 modelName，其次用令牌允许的模型列表第一个
    const model = dto.model || token.modelName || (token.models || '').split(',')[0]?.trim();
    if (!model) {
      throw new BadRequestException('该令牌未设置对外模型名，无法下发。请先编辑令牌填写「对外模型名称」');
    }

    const baseUrl = dto.base_url || this.defaultBaseUrl();
    const res = await this.callGrant(
      '/api/apply',
      {
        target: dto.target,
        values: {
          base_url: baseUrl,
          api_key: token.key,
          model,
          provider: dto.provider || 'gateway',
          ...(dto.max_tokens ? { max_tokens: String(dto.max_tokens) } : {}),
        },
      },
      'POST',
    );

    if (!res?.ok) {
      this.logger.error(`授权下发失败 target=${dto.target}: ${res?.error}`);
      // 失败也要留一条记录，便于用户看到哪一步没成
      const failed = this.grantRepo.create({
        tokenId: token.id,
        tokenName: token.name,
        targetKey: dto.target,
        targetLabel: target.label,
        model,
        baseUrl,
        status: 'failed',
        grantedBy: operator?.id || null,
        grantedByName: operator?.nickname || operator?.username || null,
        message: res?.error || '下发失败',
      } as Partial<TokenGrant>);
      await this.grantRepo.save(failed);
      throw new BadRequestException(`授权下发失败：${res?.error || '未知错误'}`);
    }

    // 覆盖式授权：同一个目标只保留一条 active 记录。
    // 注意不能排除「同一令牌」—— 同一个令牌重复授权同一目标时，
    // 旧记录也必须撤销，否则列表里会堆出多条 active（看起来像重复授权）。
    await this.grantRepo
      .createQueryBuilder()
      .update(TokenGrant)
      .set({ status: 'revoked', revokedAt: new Date() })
      .where('targetKey = :t AND status = :s', {
        t: dto.target,
        s: 'active',
      })
      .execute();

    const saved = this.grantRepo.create({
      tokenId: token.id,
      tokenName: token.name,
      targetKey: dto.target,
      targetLabel: target.label,
      model,
      baseUrl,
      status: 'active',
      grantedBy: operator?.id || null,
      grantedByName: operator?.nickname || operator?.username || null,
      message: res?.applied?.length
        ? `已下发字段：${res.applied.join(', ')}`
        : '已下发',
    } as Partial<TokenGrant>);
    const record = (await this.grantRepo.save(saved)) as TokenGrant;

    await this.logsBufferService.add({
      type: 'grant',
      model: model,
      tokenId: token.id,
      tokenName: token.name,
      promptTokens: 0,
      completionTokens: 0,
      totalTokens: 0,
      success: true,
      errorMessage: `授权 ${target.label}（${dto.target}）使用令牌 ${token.name}`,
      userIp: operator?.id,
    });

    return record;
  }

  /** 撤销授权：清理目标侧配置 */
  async revoke(id: number, operator?: { id?: string; username?: string; nickname?: string }) {
    const grant = await this.grantRepo.findOne({ where: { id } });
    if (!grant) throw new NotFoundException(`授权记录 #${id} 不存在`);
    if (grant.status === 'revoked') return grant;

    const res = await this.callGrant('/api/revoke', { target: grant.targetKey }, 'POST');
    if (!res?.ok) {
      grant.message = `撤销失败：${res?.error || '未知错误'}`;
      await this.grantRepo.save(grant);
      throw new BadRequestException(`撤销失败：${res?.error || '未知错误'}`);
    }

    grant.status = 'revoked';
    grant.revokedAt = new Date();
    grant.message = '已撤销';
    await this.grantRepo.save(grant);

    await this.logsBufferService.add({
      type: 'grant',
      model: grant.model,
      tokenId: grant.tokenId,
      tokenName: grant.tokenName,
      promptTokens: 0,
      completionTokens: 0,
      totalTokens: 0,
      success: true,
      errorMessage: `撤销 ${grant.targetLabel}（${grant.targetKey}）对令牌 ${grant.tokenName} 的授权`,
      userIp: operator?.id,
    });

    return grant;
  }

  // ---------- 令牌失效联动 ----------

  /**
   * 令牌被删除或禁用时，把所有依赖它的下游授权一并撤销。
   * 不这么做的话，令牌虽然失效了，目标应用手里的旧密钥却还能继续用 ——
   * 等于「禁用」这个动作名存实亡。
   */
  async onTokenRevoked(payload: TokenRevokedPayload) {
    try {
      const grants = await this.grantRepo.find({
        where: { tokenId: payload.tokenId, status: 'active' },
      });
      if (!grants.length) return;

      for (const g of grants) {
        const res = await this.callGrant('/api/revoke', { target: g.targetKey }, 'POST');
        g.status = res?.ok ? 'revoked' : 'failed';
        g.revokedAt = new Date();
        g.message = res?.ok
          ? `令牌${payload.deleted ? '已删除' : '已禁用'}，自动撤销授权`
          : `令牌已失效但撤销下发失败：${res?.error || '未知错误'}`;
        await this.grantRepo.save(g);
        this.logger.warn(
          `令牌 ${payload.tokenName} 失效，已自动撤销 ${g.targetKey} 的授权（${g.message}）`,
        );
      }
    } catch (e: any) {
      this.logger.error(`令牌失效联动撤销异常：${e?.message || e}`);
    }
  }

  /** 网关自身的接入地址（下发给应用用） */
  private defaultBaseUrl(): string {
    const explicit = process.env.GRANT_TARGET_BASE_URL;
    if (explicit) return explicit;
    // 应用都在 .88 本机，走回环即可；对外访问用公网域名
    return process.env.GRANT_PUBLIC_BASE_URL || 'http://127.0.0.1:18003/api/v1/models';
  }
}
